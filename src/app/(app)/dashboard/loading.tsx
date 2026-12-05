import { PageSkeleton } from "@/components/ui/page-skeleton";

/** D201: the shape of this place while its page loads (the tap answers at once). */
export default function Loading() {
  return <PageSkeleton shape="cards" />;
}
