import { requireAuth } from '../_lib/auth';
import { enforceAiRateLimit } from '../_lib/ai';
import { getDb } from '../_lib/db';
import { parseBody, requireMethod, withHandler } from '../_lib/http';
import { mapProfileView } from '../_lib/rowMappers';
import { asBoolean, asNumber, asString } from '../_lib/rest';
import { profileInputSchema } from '../../lib/validators';

type Row = Record<string, unknown>;

function defaultProfileRow(userId: string): Row {
  return {
    id: userId,
    full_name: null,
    avatar_url: null,
    job_title: null,
    dream: null,
    primary_goal: 'wealth',
    experience_level: 'beginner',
    income_type: 'salaried',
    monthly_income: 0,
    default_fy: '2026-27',
    default_regime: 'auto',
    onboarding_completed: false,
    is_sample_seeded: false,
  };
}

export default withHandler(async (req, res) => {
  const method = requireMethod(req, 'GET', 'PUT');
  const { userId } = await requireAuth(req);
  const sql = getDb();

  const rows = (await sql`
    select * from public.profiles where id = ${userId} limit 1
  `) as Row[];
  const existing = rows[0] ?? null;

  if (method === 'GET') {
    return {
      profile: mapProfileView((existing ?? defaultProfileRow(userId)) as Parameters<typeof mapProfileView>[0]),
    };
  }

  await enforceAiRateLimit(res, {
    userId,
    endpoint: 'profile-write',
    limit: 30,
    windowSeconds: 3600,
  });

  const input = await parseBody(req, profileInputSchema);
  const base = existing ?? defaultProfileRow(userId);

  const merged = {
    full_name: input.fullName !== undefined ? input.fullName : asString(base.full_name),
    avatar_url: input.avatarUrl !== undefined ? input.avatarUrl : asString(base.avatar_url),
    job_title: input.jobTitle !== undefined ? input.jobTitle : asString(base.job_title),
    dream: input.dream !== undefined ? input.dream : asString(base.dream),
    primary_goal: input.primaryGoal ?? base.primary_goal ?? 'wealth',
    experience_level: input.experienceLevel ?? base.experience_level ?? 'beginner',
    income_type: input.incomeType ?? base.income_type ?? 'salaried',
    monthly_income:
      input.monthlyIncome !== undefined
        ? input.monthlyIncome
        : asNumber(base.monthly_income, 0),
    default_fy: input.defaultFy ?? base.default_fy ?? '2026-27',
    default_regime: input.defaultRegime ?? base.default_regime ?? 'auto',
    onboarding_completed:
      input.onboardingCompleted !== undefined
        ? input.onboardingCompleted
        : asBoolean(base.onboarding_completed),
  };

  const queries: Array<ReturnType<typeof sql>> = [
    sql`
      insert into public.profiles (
        id, full_name, avatar_url, job_title, dream, primary_goal,
        experience_level, income_type, monthly_income, default_fy,
        default_regime, onboarding_completed, updated_at
      )
      values (
        ${userId}, ${merged.full_name}, ${merged.avatar_url}, ${merged.job_title},
        ${merged.dream}, ${merged.primary_goal}, ${merged.experience_level},
        ${merged.income_type}, ${merged.monthly_income}, ${merged.default_fy},
        ${merged.default_regime}, ${merged.onboarding_completed}, now()
      )
      on conflict (id) do update set
        full_name = excluded.full_name,
        avatar_url = excluded.avatar_url,
        job_title = excluded.job_title,
        dream = excluded.dream,
        primary_goal = excluded.primary_goal,
        experience_level = excluded.experience_level,
        income_type = excluded.income_type,
        monthly_income = excluded.monthly_income,
        default_fy = excluded.default_fy,
        default_regime = excluded.default_regime,
        onboarding_completed = excluded.onboarding_completed,
        updated_at = now()
      returning *
    `,
  ];

  const seenGoalNames = new Set<string>();
  for (const goal of input.goals ?? []) {
    const nameKey = goal.name.trim().toLowerCase();
    if (!nameKey || seenGoalNames.has(nameKey)) continue;
    seenGoalNames.add(nameKey);
    queries.push(sql`
      insert into public.goals (user_id, name, target_amount, category, icon, is_sample)
      select
        ${userId},
        ${goal.name.trim()},
        ${goal.targetAmount},
        ${goal.category?.trim() || 'General'},
        ${goal.icon?.trim() || 'Target'},
        false
      where not exists (
        select 1 from public.goals
        where user_id = ${userId} and lower(name) = ${nameKey}
      )
      returning id, name
    `);
  }

  const results = (await sql.transaction(queries)) as Row[][];
  const saved = results?.[0]?.[0] ?? {
    id: userId,
    ...merged,
    is_sample_seeded: Boolean(base.is_sample_seeded),
  };
  const goalsCreated = (results ?? [])
    .slice(1)
    .reduce((count, result) => count + (Array.isArray(result) ? result.length : 0), 0);

  return {
    profile: mapProfileView(saved as Parameters<typeof mapProfileView>[0]),
    goalsCreated,
  };
});
