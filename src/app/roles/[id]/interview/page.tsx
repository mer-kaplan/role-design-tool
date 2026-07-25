import { notFound, redirect } from 'next/navigation';
import type { UIMessage } from 'ai';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { Interview } from '@/components/interview';
import {
  sectionLabel,
  sectionNumber,
  elapsedMinutes,
  SECTIONS,
  TOTAL_TARGET_MINUTES,
  type InterviewState,
} from '@/lib/interview';

export default async function InterviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: roleId } = await params;
  const supabase = await createSupabaseServerClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  // Row-Level Security means an id belonging to someone else simply returns
  // nothing here, which surfaces as a 404 rather than leaking its existence.
  const { data: role } = await supabase
    .from('roles_reqs')
    .select('id, title, status')
    .eq('id', roleId)
    .maybeSingle();

  if (!role) notFound();

  const { data: session } = await supabase
    .from('interview_sessions')
    .select('id, state, completed_at')
    .eq('role_req_id', roleId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!session) {
    // The role exists but no interview was ever started (e.g. the browser died
    // between the two calls in NewRoleForm). Send them back to start it.
    redirect('/dashboard');
  }

  const { data: rows } = await supabase
    .from('messages')
    .select('id, role, content')
    .eq('session_id', session.id)
    .in('role', ['user', 'assistant'])
    .order('created_at', { ascending: true });

  const initialMessages: UIMessage[] = (rows ?? []).map((m) => ({
    id: m.id,
    role: m.role as 'user' | 'assistant',
    parts: [{ type: 'text', text: m.content }],
  }));

  const state = session.state as InterviewState;

  return (
    <Interview
      roleId={role.id}
      sessionId={session.id}
      roleTitle={role.title}
      initialMessages={initialMessages}
      initialState={{
        currentSection: state.currentSection,
        sectionLabel: sectionLabel(state.currentSection),
        sectionNumber: sectionNumber(state.currentSection),
        totalSections: SECTIONS.length,
        progressPct: state.progressPct ?? 0,
        elapsedMinutes: elapsedMinutes(state),
        targetMinutes: TOTAL_TARGET_MINUTES,
        northStarGoal: state.northStarGoal,
        isComplete: state.currentSection === 'complete',
        completedAt: session.completed_at,
      }}
    />
  );
}
