import fs from 'fs';
import path from 'path';
import { createClient } from '@sanity/client';

export interface UploadItem {
  id: string;
  filePath: string;
  mediaType: 'photo' | 'audio' | 'video';
  eventSlug: string;
  duration?: number;
  posterPath?: string;
  gifPath?: string;
}

export class SanityUploader {
  private client: ReturnType<typeof createClient> | null = null;
  private queue: UploadItem[] = [];
  private isUploading = false;

  constructor(projectId?: string, dataset?: string, token?: string) {
    if (projectId && dataset && token) {
      this.client = createClient({
        projectId,
        dataset,
        token,
        useCdn: false,
        apiVersion: '2023-05-03',
      });
      console.log('[SanityUploader] Initialized Sanity Uploader worker.');
    } else {
      console.warn('[SanityUploader] Sanity credentials not provided, running in offline/queue mode.');
    }
  }

  addToQueue(item: UploadItem): void {
    console.log(`[SanityUploader] Added item to upload queue: ${item.mediaType} -> ${item.filePath}`);
    this.queue.push(item);
    this.processQueue();
  }

  private async processQueue(): Promise<void> {
    if (this.isUploading || this.queue.length === 0 || !this.client) return;

    this.isUploading = true;
    const item = this.queue.shift()!;

    try {
      console.log(`[SanityUploader] Uploading ${item.mediaType} asset to Sanity...`);

      // 1. Upload main file asset
      const fileStream = fs.createReadStream(item.filePath);
      const asset = await this.client.assets.upload(
        item.mediaType === 'photo' ? 'image' : 'file',
        fileStream,
        { filename: path.basename(item.filePath) }
      );

      let posterAssetUrl = '';
      let gifAssetUrl = '';

      // Upload secondary poster / GIF if present
      if (item.posterPath && fs.existsSync(item.posterPath)) {
        const posterAsset = await this.client.assets.upload('image', fs.createReadStream(item.posterPath));
        posterAssetUrl = posterAsset.url;
      }

      if (item.gifPath && fs.existsSync(item.gifPath)) {
        const gifAsset = await this.client.assets.upload('file', fs.createReadStream(item.gifPath));
        gifAssetUrl = gifAsset.url;
      }

      // 2. Fetch event document ID
      const eventDoc = await this.client.fetch(
        `*[_type == "event" && slug.current == $slug][0]._id`,
        { slug: item.eventSlug }
      );

      if (eventDoc) {
        // 3. Append item to Sanity event gallery
        const galleryItem: any = {
          _key: `item_${Date.now()}`,
          mediaType: item.mediaType,
          created: new Date().toISOString(),
          alt: `Event ${item.mediaType} capture`,
        };

        if (item.mediaType === 'photo') {
          galleryItem._type = 'image';
          galleryItem.asset = { _type: 'reference', _ref: asset._id };
        } else if (item.mediaType === 'video') {
          galleryItem._type = 'image';
          if (posterAssetUrl) galleryItem.asset = { _type: 'reference', _ref: asset._id };
          galleryItem.videoUrl = asset.url;
          if (gifAssetUrl) galleryItem.waveformUrl = gifAssetUrl; // Use waveformUrl field for slingshot GIF preview
        } else if (item.mediaType === 'audio') {
          galleryItem._type = 'image';
          galleryItem.audioUrl = asset.url;
        }

        await this.client
          .patch(eventDoc)
          .setIfMissing({ gallery: [] })
          .append('gallery', [galleryItem])
          .commit();

        console.log(`[SanityUploader] Successfully synced ${item.mediaType} capture to event document ${eventDoc}!`);
      }
    } catch (err) {
      console.error('[SanityUploader] Error uploading item, requeueing:', err);
      this.queue.unshift(item); // Requeue item for retry
    } finally {
      this.isUploading = false;
      if (this.queue.length > 0) {
        setTimeout(() => this.processQueue(), 2000);
      }
    }
  }
}
