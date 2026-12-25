import { NextRequest, NextResponse } from 'next/server'

export async function POST(request: NextRequest) {
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ message: 'Not found' }, { status: 404 })
  }

  try {
    const body = await request.json()
    const value = typeof body?.testDatetime === 'string' ? body.testDatetime.slice(0, 40) : ''
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)) {
      return NextResponse.json({ message: 'Invalid datetime' }, { status: 400 })
    }

    const [datePart, timePart] = value.split(' ')
    const [year, month, day] = datePart.split('-').map(Number)
    const [hour, minute, second] = timePart.split(':').map(Number)
    const date = new Date(year, month - 1, day, hour, minute, second)

    return NextResponse.json({
      input: value,
      iso: date.toISOString(),
      local: date.toString(),
      timezoneOffsetMinutes: date.getTimezoneOffset(),
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return NextResponse.json({ message: 'Invalid request' }, { status: 400 })
  }
}
