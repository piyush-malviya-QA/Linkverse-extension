import { describe, it, expect } from 'vitest'
import { getImageExpiry, isImageExpiringSoon } from '../imageExpiry'

// The URL from the original bug report: 403 "URL signature expired".
const REPORTED_FBCDN =
  'https://instagram.fnag4-2.fna.fbcdn.net/v/t39.30808-6/707545315_1528465948807803_2413297713121336040_n.jpg' +
  '?stp=dst-jpg_e35_tt6&_nc_cat=106&ccb=7-5&_nc_sid=58cdad&oh=00_AQAEsWgJrcTK07wIbFUhGhHGGE22zCZP7-2nHjhmO5vdMg&oe=6A4AF7D3'

const NOW = Date.UTC(2026, 8, 25)
const DAY = 86_400_000
const hex = (ms: number) => Math.floor(ms / 1000).toString(16)

describe('getImageExpiry', () => {
  it('reads fbcdn oe as hex unix seconds', () => {
    expect(getImageExpiry(REPORTED_FBCDN)).toBe(0x6a4af7d3 * 1000)
    expect(isImageExpiringSoon(REPORTED_FBCDN, 0, NOW)).toBe(true)
  })

  it('flags cdninstagram URLs inside the horizon only', () => {
    expect(isImageExpiringSoon(`https://scontent.cdninstagram.com/a.jpg?oe=${hex(NOW + DAY)}`, 2 * DAY, NOW)).toBe(true)
    expect(isImageExpiringSoon(`https://scontent.cdninstagram.com/a.jpg?oe=${hex(NOW + 10 * DAY)}`, 2 * DAY, NOW)).toBe(false)
  })

  it('reads CloudFront Expires and S3 SigV4', () => {
    expect(getImageExpiry('https://d1.cloudfront.net/a.jpg?Expires=1790000000&Signature=x')).toBe(1790000000 * 1000)
    expect(getImageExpiry('https://b.s3.amazonaws.com/a.jpg?X-Amz-Date=20260925T000000Z&X-Amz-Expires=3600'))
      .toBe(NOW + 3600 * 1000)
  })

  it('returns null for unsigned, foreign-host and garbage URLs', () => {
    expect(getImageExpiry('https://i.ytimg.com/vi/abc/maxresdefault.jpg')).toBeNull()
    expect(getImageExpiry('https://example.com/a.jpg?oe=6A4AF7D3')).toBeNull()
    expect(getImageExpiry('not a url')).toBeNull()
    expect(getImageExpiry(undefined)).toBeNull()
  })
})
