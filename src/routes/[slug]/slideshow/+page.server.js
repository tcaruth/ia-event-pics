import { getEvent } from '$lib/events.server.js';
import { error } from '@sveltejs/kit';

export async function load({ params }) {
  const event = await getEvent(params.slug);
  if (!event) {
    throw error(404, 'Event not found');
  }

  return {
    event,
  };
}
