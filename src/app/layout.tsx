import type { Metadata, Viewport } from 'next'

export const metadata: Metadata = {
  title: 'Credit Dashboard',
  description: 'Katie & Stephen — card credits, trips, and hotel stacking',
  applicationName: 'Credits',
  appleWebApp: { capable: true, title: 'Credits', statusBarStyle: 'default' },
  formatDetection: { telephone: false },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#ffffff',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <style dangerouslySetInnerHTML={{ __html: `
          *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
          /* Shared family look (phone-apps/shared/theme.css): white, navy, serif titles, the phone's own fonts */
          :root {
            --canvas: #f5f5f7;
            --ink:    #14171c;
            --ox:     #162e51;
            --terra:  #2f5f9e;
            --sand:   #dfe2e8;
            --bark:   #5b6270;
          }
          html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
          body {
            font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            -webkit-font-smoothing: antialiased;
            background: var(--canvas);
            color: var(--ink);
            min-height: 100vh;
            -webkit-tap-highlight-color: transparent;
            overflow-x: hidden;
          }
          .fr { font-family: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, "Times New Roman", serif; font-weight: 500; letter-spacing: -.015em; }
          button, input, select, textarea { font-family: inherit; }
          button, [role=button] { touch-action: manipulation; }

          /* ── Phone ─────────────────────────────────────────── */
          @media (max-width: 767px) {
            /* 16px stops iOS Safari zooming in on focus */
            input, select, textarea { font-size: 16px !important; }
            main button { min-height: 38px; }
            /* text-link buttons stay inline */
            main p button, main span button,
            main button[style*="padding:0"], main button[style*="padding: 0px"] { min-height: 0; }
            main .cc-hero-num { font-size: 36px !important; }
            .cc-form-grid { grid-template-columns: 1fr !important; }
            .cc-fill { width: 100% !important; flex: 1 1 100%; }
          }
        ` }} />
      </head>
      <body>{children}</body>
    </html>
  )
}
