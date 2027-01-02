import Image from "next/image";
import type { FoodPhoto as FoodPhotoData } from "@/data/food-photos";

export function FoodPhoto({
  photo,
  className = "",
  sizes,
}: {
  photo: FoodPhotoData;
  className?: string;
  sizes: string;
}) {
  return (
    <Image
      src={photo.src}
      alt={photo.alt}
      width={photo.width}
      height={photo.height}
      sizes={sizes}
      loading="lazy"
      className={`h-full w-full object-cover ${className}`.trim()}
    />
  );
}
