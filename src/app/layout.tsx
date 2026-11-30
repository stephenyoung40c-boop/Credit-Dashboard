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
  themeColor: '#F5F1EA',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,300;0,9..144,400;1,9..144,300&family=Inter:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
        <style dangerouslySetInnerHTML={{ __html: `
          *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
          :root {
            --canvas: #F5F1EA;
            --ink:    #1C1917;
            --ox:     #6B1A1A;
            --terra:  #B85C38;
            --sand:   #D4C5A9;
            --bark:   #8B7355;
          }
          html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
          body {
            font-family: 'Inter', system-ui, sans-serif;
            background: var(--canvas);
            color: var(--ink);
            min-height: 100vh;
            -webkit-tap-highlight-color: transparent;
            overflow-x: hidden;
          }
          .fr { font-family: 'Fraunces', Georgia, serif; font-weight: 300; }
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
