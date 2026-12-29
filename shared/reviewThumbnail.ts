import type { ReviewMark } from './review.js'

// Also embedded in the standalone review page. Keep this function self-contained.
// Return a 5:3 window in normalized image coordinates, centered as closely as the edges allow.
export function thumbnailCrop(mark: Omit<ReviewMark, 'id'>, imageWidth: number, imageHeight: number) {
  const ratio = 5 / 3 * imageHeight / imageWidth
  const target = Math.max(mark.width * 1.32, mark.height * ratio * 2.8)
  // Keep the whole mark even when it is taller or wider than the biggest inscribed crop.
  // A window extending beyond the image adds equal margins instead of stretching the text.
  const width = Math.max(mark.width, mark.height * ratio, Math.min(target, 1, ratio))
  const height = width / ratio
  return {
    x: width > 1 ? (1 - width) / 2 : Math.max(0, Math.min(1 - width, mark.x + (mark.width - width) / 2)),
    y: height > 1 ? (1 - height) / 2 : Math.max(0, Math.min(1 - height, mark.y + (mark.height - height) / 2)),
    width,
    height,
  }
}
