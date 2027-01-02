/**
 * Real customer quotes only. Leave this array empty until the owner adds reviews
 * that a named person actually gave. The homepage section renders nothing while it is empty.
 *
 * TODO(owner): add real testimonials here, for example:
 * { quote: "...", name: "...", detail: "optional city or household note" }
 */
export type Testimonial = {
  quote: string;
  name: string;
  detail?: string;
};

export const TESTIMONIALS: Testimonial[] = [];
