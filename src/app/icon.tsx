import { ImageResponse } from 'next/og'

export const size = { width: 512, height: 512 }
export const contentType = 'image/png'

export default function Icon() {
  return new ImageResponse(
    (
      <div style={{
        width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: '#6B1A1A',
      }}>
        <div style={{
          width: 330, height: 214, borderRadius: 30, background: '#F5F1EA',
          display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 34,
        }}>
          <div style={{ width: 70, height: 52, borderRadius: 10, background: '#B85C38' }} />
          <div style={{ display: 'flex', fontSize: 64, fontWeight: 700, color: '#6B1A1A', letterSpacing: -2 }}>$ credits</div>
        </div>
      </div>
    ),
    size,
  )
}
