export interface PlatformEntry {
  name: string;
  domains: string[];
  oEmbedEndpoint?: (url: string) => string;
  oEmbedComplete?: boolean;
}

export const PLATFORMS: PlatformEntry[] = [
  // ── Video ────────────────────────────────────────────────────────────────
  {
    name: 'YouTube',
    domains: ['youtube.com', 'youtu.be'],
    oEmbedEndpoint: (url) => `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`,
    oEmbedComplete: true,
  },
  {
    name: 'Vimeo',
    domains: ['vimeo.com'],
    oEmbedEndpoint: (url) => `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(url)}`,
    oEmbedComplete: true,
  },
  {
    name: 'TikTok',
    domains: ['tiktok.com'],
    oEmbedEndpoint: (url) => `https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`,
    oEmbedComplete: true,
  },
  {
    name: 'Twitch',
    domains: ['twitch.tv'],
    oEmbedEndpoint: (url) => `https://www.twitch.tv/services/oembed?url=${encodeURIComponent(url)}`,
    oEmbedComplete: true,
  },
  {
    name: 'Dailymotion',
    domains: ['dailymotion.com', 'dai.ly'],
    oEmbedEndpoint: (url) => `https://www.dailymotion.com/services/oembed?url=${encodeURIComponent(url)}&format=json`,
    oEmbedComplete: true,
  },
  {
    name: 'Wistia',
    domains: ['wistia.com', 'wi.st'],
    oEmbedEndpoint: (url) => `https://fast.wistia.com/oembed?url=${encodeURIComponent(url)}&format=json`,
  },
  {
    name: 'Netflix',
    domains: ['netflix.com'],
  },

  // ── Music / Audio ────────────────────────────────────────────────────────
  {
    name: 'Spotify',
    domains: ['spotify.com'],
    oEmbedEndpoint: (url) => `https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`,
    oEmbedComplete: true,
  },
  {
    name: 'SoundCloud',
    domains: ['soundcloud.com'],
    oEmbedEndpoint: (url) => `https://soundcloud.com/oembed?url=${encodeURIComponent(url)}&format=json`,
  },
  {
    name: 'Mixcloud',
    domains: ['mixcloud.com'],
    oEmbedEndpoint: (url) => `https://app.mixcloud.com/oembed/?url=${encodeURIComponent(url)}&format=json`,
  },
  {
    name: 'Bandcamp',
    domains: ['bandcamp.com'],
    oEmbedEndpoint: (url) => `https://bandcamp.com/oembed?url=${encodeURIComponent(url)}&format=json`,
  },

  // ── Social ───────────────────────────────────────────────────────────────
  {
    name: 'Twitter',
    domains: ['twitter.com', 'x.com'],
    oEmbedEndpoint: (url) => `https://publish.twitter.com/oembed?url=${encodeURIComponent(url)}`,
  },
  {
    name: 'Reddit',
    domains: ['reddit.com', 'redd.it'],
    oEmbedEndpoint: (url) => `https://www.reddit.com/oembed?url=${encodeURIComponent(url)}`,
  },
  {
    name: 'Instagram',
    domains: ['instagram.com'],
    oEmbedEndpoint: (url) => `https://graph.facebook.com/v18.0/instagram_oembed?url=${encodeURIComponent(url)}&format=json`,
  },
  {
    name: 'Facebook',
    domains: ['facebook.com', 'fb.com'],
  },
  {
    name: 'LinkedIn',
    domains: ['linkedin.com'],
  },
  {
    name: 'Pinterest',
    domains: ['pinterest.com', 'pin.it'],
    oEmbedEndpoint: (url) => `https://www.pinterest.com/oembed.json?url=${encodeURIComponent(url)}`,
  },
  {
    name: 'Tumblr',
    domains: ['tumblr.com'],
    oEmbedEndpoint: (url) => `https://www.tumblr.com/oembed/1.0?url=${encodeURIComponent(url)}`,
  },
  {
    name: 'Discord',
    domains: ['discord.com', 'discord.gg'],
  },
  {
    name: 'Slack',
    domains: ['slack.com'],
  },

  // ── Dev / Tech ───────────────────────────────────────────────────────────
  {
    name: 'GitHub',
    domains: ['github.com'],
  },
  {
    name: 'CodePen',
    domains: ['codepen.io'],
    oEmbedEndpoint: (url) => `https://codepen.io/api/oembed?url=${encodeURIComponent(url)}&format=json`,
  },
  {
    name: 'Stack Overflow',
    domains: ['stackoverflow.com'],
  },
  {
    name: 'DEV',
    domains: ['dev.to'],
  },
  {
    name: 'Hacker News',
    domains: ['ycombinator.com'],
  },
  {
    name: 'Figma',
    domains: ['figma.com'],
  },
  {
    name: 'Loom',
    domains: ['loom.com'],
    oEmbedEndpoint: (url) => `https://www.loom.com/v1/oembed?url=${encodeURIComponent(url)}`,
  },
  {
    name: 'Speaker Deck',
    domains: ['speakerdeck.com'],
    oEmbedEndpoint: (url) => `https://speakerdeck.com/oembed.json?url=${encodeURIComponent(url)}`,
  },

  // ── Publishing / Blogs ───────────────────────────────────────────────────
  {
    name: 'Medium',
    domains: ['medium.com'],
  },
  {
    name: 'WordPress.com',
    domains: ['wordpress.com'],
    oEmbedEndpoint: (url) => `https://public-api.wordpress.com/oembed/?url=${encodeURIComponent(url)}&format=json`,
  },
  {
    name: 'SlideShare',
    domains: ['slideshare.net'],
    oEmbedEndpoint: (url) => `https://www.slideshare.net/api/oembed/2?url=${encodeURIComponent(url)}&format=json`,
  },
  {
    name: 'Issuu',
    domains: ['issuu.com'],
    oEmbedEndpoint: (url) => `https://issuu.com/oembed?url=${encodeURIComponent(url)}&format=json`,
  },
  {
    name: 'DeviantArt',
    domains: ['deviantart.com', 'fav.me'],
    oEmbedEndpoint: (url) => `https://backend.deviantart.com/oembed?url=${encodeURIComponent(url)}&format=json`,
  },

  // ── Photos ───────────────────────────────────────────────────────────────
  {
    name: 'Flickr',
    domains: ['flickr.com', 'flic.kr'],
    oEmbedEndpoint: (url) => `https://www.flickr.com/services/oembed?url=${encodeURIComponent(url)}&format=json`,
  },
  {
    name: 'Giphy',
    domains: ['giphy.com', 'gph.is'],
    oEmbedEndpoint: (url) => `https://giphy.com/services/oembed?url=${encodeURIComponent(url)}&format=json`,
  },
  {
    name: 'Dribbble',
    domains: ['dribbble.com'],
    oEmbedEndpoint: (url) => `https://dribbble.com/shots/oembed?url=${encodeURIComponent(url)}&format=json`,
  },
  {
    name: 'Behance',
    domains: ['behance.net'],
  },

  // ── Reference ────────────────────────────────────────────────────────────
  {
    name: 'Wikipedia',
    domains: ['wikipedia.org'],
  },
  {
    name: 'Kickstarter',
    domains: ['kickstarter.com'],
    oEmbedEndpoint: (url) => `https://www.kickstarter.com/services/oembed?url=${encodeURIComponent(url)}`,
  },

  // ── Shopping ─────────────────────────────────────────────────────────────
  {
    name: 'Amazon',
    domains: ['amazon.com', 'amazon.co.uk', 'amazon.ca', 'amazon.de', 'amazon.fr', 'amazon.in', 'amazon.co.jp', 'amzn.to'],
  },

  // ── Productivity ─────────────────────────────────────────────────────────
  {
    name: 'Google',
    domains: ['google.com'],
  },
  {
    name: 'Notion',
    domains: ['notion.so', 'notion.site'],
  },
];
