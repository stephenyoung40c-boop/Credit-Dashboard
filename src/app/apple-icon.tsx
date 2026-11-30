import { ImageResponse } from 'next/og'

export const size = { width: 180, height: 180 }
export const contentType = 'image/png'

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{
        width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: '#6B1A1A',
      }}>
        <div style={{
          width: 120, height: 78, borderRadius: 11, background: '#F5F1EA',
          display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 12,
        }}>
          <div style={{ width: 26, height: 19, borderRadius: 4, background: '#B85C38' }} />
          <div style={{ display: 'flex', fontSize: 22, fontWeight: 700, color: '#6B1A1A', letterSpacing: -0.5 }}>$ credits</div>
        </div>
      </div>
    ),
    size,
  )
}
