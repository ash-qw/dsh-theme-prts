// libvips reports AVIF as an AV1 stream in the HEIF container. Other HEIF
// codecs (including HEVC) are outside the theme's upload contract.
export function supportedImageFormat({ format, compression }, { gif = false } = {}) {
  return ['png', 'jpeg', 'webp', 'avif'].includes(format)
    || (format === 'heif' && compression === 'av1')
    || (gif && format === 'gif')
}
