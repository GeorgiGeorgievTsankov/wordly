'use server';

import { createClient } from '@/lib/supabase/server';
import { normalizeHeadword, validateWordPayload } from '@/lib/validation/vocabulary';
import { revalidatePath } from 'next/cache';

/**
 * Asserts that the currently logged-in user is an administrator.
 */
async function assertAdmin(supabase) {
  const { data: { user }, error: authErr } = await supabase.auth.getUser();
  if (authErr || !user) throw new Error('Unauthorized');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (profile?.role !== 'admin') {
    throw new Error('Forbidden: Administrator access required.');
  }

  return user;
}

/**
 * Fetches high-level metrics for the Admin Dashboard.
 */
export async function getAdminMetricsAction() {
  const supabase = await createClient();

  try {
    await assertAdmin(supabase);

    const [usersRes, wordsRes, submissionsRes, customWordsRes] = await Promise.all([
      supabase.from('profiles').select('*', { count: 'exact', head: true }),
      supabase.from('words').select('*', { count: 'exact', head: true }),
      supabase.from('word_submissions').select('*', { count: 'exact', head: true }).eq('status', 'PENDING'),
      supabase.from('user_custom_words').select('*', { count: 'exact', head: true }),
    ]);

    return {
      success: true,
      metrics: {
        totalUsers: usersRes.count || 0,
        totalWords: wordsRes.count || 0,
        pendingSubmissions: submissionsRes.count || 0,
        totalCustomWords: customWordsRes.count || 0,
      },
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

const POS_CATEGORY_SLUGS = {
  noun: 'nouns',
  verb: 'verbs',
  adjective: 'adjectives',
  adverb: 'adverbs',
};

/**
 * Fetches pending and historical submissions for admin moderation.
 */
export async function getAdminSubmissionsAction() {
  const supabase = await createClient();

  try {
    await assertAdmin(supabase);

    const { data, error } = await supabase
      .from('word_submissions')
      .select(`
        id,
        user_id,
        headword,
        part_of_speech,
        translation,
        definition,
        example_en,
        example_bg,
        explanation,
        admin_note,
        status,
        created_at,
        reviewed_at,
        submitter:profiles!word_submissions_user_id_fkey (display_name, username)
      `)
      .order('created_at', { ascending: false });

    if (error) throw error;

    return { success: true, submissions: data || [] };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/**
 * Moderates a submission: approves atomically via database function or rejects.
 */
export async function moderateSubmissionAction({ submissionId, action, rejectionReason }) {
  const supabase = await createClient();

  try {
    const adminUser = await assertAdmin(supabase);

    if (action === 'approve') {
      // Match part_of_speech to default category if available
      let categoryId = null;
      const { data: sub } = await supabase
        .from('word_submissions')
        .select('part_of_speech')
        .eq('id', submissionId)
        .single();

      const catSlug = POS_CATEGORY_SLUGS[sub?.part_of_speech?.toLowerCase()];
      if (catSlug) {
        const { data: cat } = await supabase
          .from('categories')
          .select('id')
          .eq('slug', catSlug)
          .single();
        categoryId = cat?.id || null;
      }

      // Call atomic SECURITY DEFINER DB function
      const { data, error } = await supabase.rpc('approve_word_submission', {
        p_submission_id: submissionId,
        p_admin_id: adminUser.id,
        p_category_id: categoryId,
      });

      if (error) throw error;
      revalidatePath('/admin');
      revalidatePath('/admin/submissions');
      revalidatePath('/admin/words');
      revalidatePath('/words');
      revalidatePath('/learn');
      return { success: true, wordId: data };
    } else {
      // Reject
      const { error } = await supabase
        .from('word_submissions')
        .update({
          status: 'REJECTED',
          admin_note: rejectionReason || 'Does not meet dictionary guidelines',
          reviewed_by: adminUser.id,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', submissionId);

      if (error) throw error;
      revalidatePath('/admin');
      revalidatePath('/admin/submissions');
      return { success: true };
    }
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/**
 * Fetches paginated core dictionary words for admin management & deletion.
 */
export async function getAdminWordsAction({
  search = '',
  pos = '',
  difficulty = '',
  sort = 'alpha',
  page = 1,
  pageSize = 40,
} = {}) {
  const supabase = await createClient();

  try {
    await assertAdmin(supabase);

    const safePage = Math.max(1, Number(page) || 1);
    const safeSize = Math.min(100, Math.max(10, Number(pageSize) || 40));
    const offset = (safePage - 1) * safeSize;

    let query = supabase
      .from('words')
      .select(
        `id, headword, normalized_headword, part_of_speech, difficulty, status, created_at,
         word_meanings ( id, translation, sort_order ),
         word_categories ( categories ( id, name ) )`,
        { count: 'exact' }
      );

    const trimmedSearch = String(search || '').trim();
    if (trimmedSearch) {
      // Strip PostgREST `.or()` delimiters so user input cannot break query syntax
      const safeTerm = trimmedSearch.replace(/[,()]/g, ' ').trim();
      if (safeTerm) {
        const { data: meaningMatches } = await supabase
          .from('word_meanings')
          .select('word_id')
          .ilike('translation', `%${safeTerm}%`)
          .limit(200);

        const matchedIds = [
          ...new Set((meaningMatches || []).map((m) => m.word_id).filter(Boolean)),
        ];

        const orFilters = [
          `headword.ilike.%${safeTerm}%`,
          `normalized_headword.ilike.%${safeTerm}%`,
        ];
        if (matchedIds.length > 0) {
          orFilters.push(`id.in.(${matchedIds.join(',')})`);
        }
        query = query.or(orFilters.join(','));
      }
    }

    if (pos) {
      query = query.eq('part_of_speech', pos);
    }

    if (difficulty) {
      query = query.eq('difficulty', difficulty);
    }

    if (sort === 'newest') {
      query = query.order('created_at', { ascending: false });
    } else {
      query = query.order('headword', { ascending: true });
    }

    query = query.range(offset, offset + safeSize - 1);

    const { data, count, error } = await query;
    if (error) throw error;

    const total = count || 0;
    return {
      success: true,
      words: data || [],
      total,
      page: safePage,
      totalPages: Math.max(1, Math.ceil(total / safeSize)),
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/**
 * Deletes a word from the core dictionary.
 */
export async function deleteAdminWordAction(wordId) {
  const supabase = await createClient();

  try {
    await assertAdmin(supabase);

    const { error } = await supabase
      .from('words')
      .delete()
      .eq('id', wordId);

    if (error) throw error;

    revalidatePath('/admin');
    revalidatePath('/admin/words');
    revalidatePath('/words');
    revalidatePath('/learn');
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

function normalizeDifficulty(val) {
  if (!val) return 'beginner';
  const lower = String(val).toLowerCase().trim();
  if (['a1', 'a2', 'beginner', 'easy'].includes(lower)) return 'beginner';
  if (['b1', 'b2', 'intermediate', 'medium'].includes(lower)) return 'intermediate';
  if (['c1', 'c2', 'advanced', 'hard'].includes(lower)) return 'advanced';
  return 'beginner';
}

/**
 * Bulk imports words from CSV or JSON.
 * Validates, handles duplicates & multi-meanings, links categories, and logs to import_batches.
 */
export async function importWordsBatchAction({ filename, format = 'csv', rows = [] }) {
  const supabase = await createClient();

  try {
    const adminUser = await assertAdmin(supabase);

    // 1. Fetch existing categories into lookup map
    const { data: allCategories } = await supabase
      .from('categories')
      .select('id, name, slug');

    const categoryMap = new Map();
    for (const cat of allCategories || []) {
      categoryMap.set(cat.slug.toLowerCase(), cat.id);
      categoryMap.set(cat.name.toLowerCase(), cat.id);
    }

    let importedWordsCount = 0;
    let updatedWordsCount = 0;
    let meaningsCount = 0;
    let duplicateCount = 0;
    let errorCount = 0;
    const errorDetails = [];

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      try {
        const rawHeadword = (r.headword || '').trim();
        const rawTranslation = (r.translation || '').trim();

        if (!rawHeadword || !rawTranslation) {
          errorCount += 1;
          errorDetails.push({ row: i + 1, error: 'Both English headword and Bulgarian translation are required.' });
          continue;
        }

        const normHeadword = normalizeHeadword(rawHeadword);
        const pos = (r.part_of_speech || 'noun').toLowerCase().trim();
        const diff = normalizeDifficulty(r.difficulty);

        // Parse accepted_translations
        let accepted = [];
        if (Array.isArray(r.accepted_translations)) {
          accepted = r.accepted_translations.map((s) => String(s).trim()).filter(Boolean);
        } else if (typeof r.accepted_translations === 'string' && r.accepted_translations.trim()) {
          accepted = r.accepted_translations
            .split(/[|,]/)
            .map((s) => s.trim())
            .filter(Boolean);
        }

        // 1. Check if word already exists in words table
        let wordId = null;
        const { data: existingWord } = await supabase
          .from('words')
          .select('id')
          .eq('normalized_headword', normHeadword)
          .eq('part_of_speech', pos)
          .maybeSingle();

        if (existingWord) {
          wordId = existingWord.id;
          updatedWordsCount += 1;
        } else {
          // Insert new word
          const { data: newWord, error: wordErr } = await supabase
            .from('words')
            .insert({
              headword: rawHeadword,
              normalized_headword: normHeadword,
              part_of_speech: pos,
              difficulty: diff,
              status: 'active',
              source: r.source || filename || 'admin_import',
              source_rank: r.source_rank ? parseInt(r.source_rank, 10) : null,
            })
            .select('id')
            .single();

          if (wordErr) throw wordErr;
          wordId = newWord.id;
          importedWordsCount += 1;
        }

        // 2. Link category
        let targetCatId = null;
        if (r.category) {
          targetCatId = categoryMap.get(r.category.toLowerCase().trim()) || null;
        }
        if (!targetCatId) {
          // Auto-match by part of speech (e.g. noun -> nouns, verb -> verbs)
          const pluralPos = pos.endsWith('s') ? pos : `${pos}s`;
          targetCatId = categoryMap.get(pluralPos) || categoryMap.get(pos) || null;
        }

        if (targetCatId && wordId) {
          await supabase
            .from('word_categories')
            .upsert({ word_id: wordId, category_id: targetCatId }, { onConflict: 'word_id,category_id' });
        }

        // 3. Insert meaning if not an exact duplicate
        const { data: existingMeaning } = await supabase
          .from('word_meanings')
          .select('id')
          .eq('word_id', wordId)
          .eq('translation', rawTranslation)
          .maybeSingle();

        if (!existingMeaning) {
          // Get current meaning count for sort_order
          const { count } = await supabase
            .from('word_meanings')
            .select('*', { count: 'exact', head: true })
            .eq('word_id', wordId);

          const exEn = r.example_en || r.example_sentence || null;
          const exBg = r.example_bg || r.example_translation || null;

          await supabase.from('word_meanings').insert({
            word_id: wordId,
            translation: rawTranslation,
            accepted_translations: accepted,
            definition: r.definition ? r.definition.trim() : null,
            example_en: exEn ? exEn.trim() : null,
            example_bg: exBg ? exBg.trim() : null,
            sort_order: count || 0,
          });
          meaningsCount += 1;
        } else {
          duplicateCount += 1;
        }
      } catch (rowErr) {
        errorCount += 1;
        errorDetails.push({ row: i + 1, error: rowErr.message });
      }
    }

    // 4. Record batch in import_batches
    await supabase.from('import_batches').insert({
      admin_id: adminUser.id,
      filename: filename || 'manual_import',
      format: format || 'csv',
      imported_count: importedWordsCount,
      updated_count: updatedWordsCount,
      duplicate_count: duplicateCount,
      skipped_count: 0,
      error_count: errorCount,
      error_details: errorDetails,
    });

    revalidatePath('/words');
    revalidatePath('/admin');
    revalidatePath('/learn');

    return {
      success: true,
      summary: {
        importedWords: importedWordsCount,
        updatedWords: updatedWordsCount,
        meaningsAdded: meaningsCount,
        duplicates: duplicateCount,
        errors: errorCount,
        errorDetails: errorDetails.slice(0, 10), // return first 10 errors if any
      },
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/**
 * Fetches the registered users list with emails and activity for administrators.
 * Falls back to profiles table (or service-role auth admin API if configured) if the RPC fails.
 */
export async function getAdminUsersAction() {
  const supabase = await createClient();
  try {
    await assertAdmin(supabase);

    const { data, error } = await supabase.rpc('get_admin_users');
    if (!error && Array.isArray(data)) {
      return { success: true, users: data };
    }

    // Fallback 1: Service-role client (if configured in environment)
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (serviceRoleKey && supabaseUrl) {
      const { createClient: createAdminClient } = await import('@supabase/supabase-js');
      const adminClient = createAdminClient(supabaseUrl, serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      const [{ data: authData, error: authErr }, { data: profilesData }, { data: progressData }] =
        await Promise.all([
          adminClient.auth.admin.listUsers({ perPage: 1000 }),
          adminClient.from('profiles').select('id, username, display_name, role, created_at'),
          adminClient.from('user_word_progress').select('user_id').eq('status', 'mastered'),
        ]);

      if (!authErr && authData?.users) {
        const profileMap = new Map((profilesData || []).map((p) => [p.id, p]));
        const masteredCounts = new Map();
        for (const row of progressData || []) {
          masteredCounts.set(row.user_id, (masteredCounts.get(row.user_id) || 0) + 1);
        }

        const merged = authData.users
          .map((u) => {
            const p = profileMap.get(u.id);
            const fallbackName = (u.email || 'user').split('@')[0];
            return {
              id: u.id,
              email: u.email || null,
              email_confirmed_at: u.email_confirmed_at || null,
              username: p?.username || fallbackName,
              display_name: p?.display_name || p?.username || fallbackName,
              role: p?.role || 'user',
              created_at: p?.created_at || u.created_at,
              last_sign_in_at: u.last_sign_in_at || null,
              words_learned: masteredCounts.get(u.id) || 0,
            };
          })
          .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

        return { success: true, users: merged };
      }
    }

    // Fallback 2: Direct query on profiles (admins can read all profiles under RLS)
    const { data: profiles, error: profilesErr } = await supabase
      .from('profiles')
      .select('id, username, display_name, role, created_at')
      .order('created_at', { ascending: false });

    if (profilesErr) {
      throw new Error(error?.message || profilesErr.message);
    }

    return {
      success: true,
      users: (profiles || []).map((p) => ({
        ...p,
        email: null,
        email_confirmed_at: null,
        last_sign_in_at: null,
        words_learned: null,
      })),
      warning: error?.message
        ? `SQL функцията get_admin_users в Supabase даде грешка (${error.message}). Профилите са заредени, но за да виждате и имейлите, обновете функцията get_admin_users в Supabase SQL Editor.`
        : null,
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/**
 * Deletes a non-admin user account (e.g. unconfirmed spam/bot registration).
 */
export async function deleteAdminUserAction(userId) {
  const supabase = await createClient();
  try {
    const admin = await assertAdmin(supabase);

    if (!userId || typeof userId !== 'string') {
      throw new Error('Невалиден идентификатор на потребител.');
    }

    if (userId === admin.id) {
      throw new Error('Не можете да изтриете собствения си акаунт.');
    }

    const { error } = await supabase.rpc('delete_admin_user', { p_user_id: userId });

    if (error) {
      // Optional fallback to service-role admin API if configured and RPC is unavailable
      const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const isMissingRpc =
        error.code === 'PGRST202' || /could not find the function/i.test(error.message || '');

      if (isMissingRpc && serviceRoleKey && supabaseUrl) {
        const { createClient: createAdminClient } = await import('@supabase/supabase-js');
        const adminClient = createAdminClient(supabaseUrl, serviceRoleKey, {
          auth: { autoRefreshToken: false, persistSession: false },
        });

        const { data: targetProfile } = await adminClient
          .from('profiles')
          .select('role')
          .eq('id', userId)
          .maybeSingle();

        if (targetProfile?.role === 'admin') {
          throw new Error('Не можете да изтриете администраторски акаунт.');
        }

        const { error: deleteErr } = await adminClient.auth.admin.deleteUser(userId);
        if (deleteErr) throw deleteErr;
      } else {
        throw new Error(error.message);
      }
    }

    revalidatePath('/admin/users');
    revalidatePath('/admin');
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}


