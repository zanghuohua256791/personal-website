import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { data, error } = await supabaseAdmin
    .from('weight_records')
    .select('*')
    .order('recorded_at', { ascending: true })

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json(data)
}

export async function POST(request: NextRequest) {
  const body = await request.json()
  const weight = Number(body.weight)
  const recordedAt = body.recorded_at || new Date().toISOString().slice(0, 10)

  if (!Number.isFinite(weight) || weight <= 0) {
    return NextResponse.json({ error: '体重必须是正数' }, { status: 400 })
  }

  const { data, error } = await supabaseAdmin
    .from('weight_records')
    .insert({
      weight,
      recorded_at: recordedAt,
      note: body.note || null,
    })
    .select()
    .single()

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json(data)
}

export async function DELETE(request: NextRequest) {
  const { id } = await request.json()
  if (!id) {
    return NextResponse.json({ error: 'id is required' }, { status: 400 })
  }

  const { error } = await supabaseAdmin.from('weight_records').delete().eq('id', id)

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ success: true })
}
