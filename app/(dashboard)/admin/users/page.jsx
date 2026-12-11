'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Users,
  Search,
  Mail,
  Calendar,
  Award,
  ShieldCheck,
  UserCheck,
  RefreshCw,
  CheckCircle2,
  Clock,
  Trash2,
  AlertTriangle,
  X,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { getAdminUsersAction, deleteAdminUserAction } from '@/lib/actions/admin';

export default function AdminUsersPage() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [warning, setWarning] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'confirmed' | 'unconfirmed'
  const [userToDelete, setUserToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadUsers = async () => {
    setLoading(true);
    setError(null);
    setWarning(null);
    try {
      const res = await getAdminUsersAction();
      if (!res.success) {
        setError(res.error || 'Failed to load user directory');
      } else {
        setUsers(res.users || []);
        if (res.warning) setWarning(res.warning);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const handleConfirmDelete = async () => {
    if (!userToDelete) return;
    setDeleting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await deleteAdminUserAction(userToDelete.id);
      if (!res.success) {
        setError(res.error || 'Неуспешно изтриване на потребителя.');
      } else {
        const deletedLabel = userToDelete.email || userToDelete.username;
        setUsers((prev) => prev.filter((u) => u.id !== userToDelete.id));
        setSuccessMsg(`Потребителят (${deletedLabel}) беше изтрит успешно.`);
        setUserToDelete(null);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setDeleting(false);
    }
  };

  const confirmedCount = users.filter((u) => Boolean(u.email_confirmed_at)).length;
  const unconfirmedCount = users.filter((u) => u.email && !u.email_confirmed_at).length;

  const filteredUsers = users.filter((u) => {
    if (statusFilter === 'confirmed' && !u.email_confirmed_at) return false;
    if (statusFilter === 'unconfirmed' && (Boolean(u.email_confirmed_at) || !u.email)) return false;

    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    const name = (u.display_name || '').toLowerCase();
    const uname = (u.username || '').toLowerCase();
    const email = (u.email || '').toLowerCase();
    return name.includes(q) || uname.includes(q) || email.includes(q);
  });

  const formatDate = (dateStr) => {
    if (!dateStr) return 'Никога';
    try {
      return new Date(dateStr).toLocaleDateString('bg-BG', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <Link
            href="/admin"
            className="inline-flex items-center text-xs font-semibold text-slate-500 hover:text-indigo-600 transition-colors mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5 mr-1" />
            <span>Назад към Админ Панела</span>
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
              Потребители
            </h1>
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200/60">
              {users.length} {users.length === 1 ? 'потребител' : 'потребителя'}
            </span>
            {unconfirmedCount > 0 && (
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200/70">
                {unconfirmedCount} {unconfirmedCount === 1 ? 'непотвърден' : 'непотвърдени'}
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Пълен списък на регистрираните потребители, техните имейли и напредък в ученето.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={loadUsers}
          disabled={loading}
          className="self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Обнови</span>
        </Button>
      </div>

      {/* Search Bar & Status Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Търси по име, потребител или имейл..."
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100 transition-all shadow-xs"
          />
        </div>

        <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200/70 self-start">
          {[
            { key: 'all', label: 'Всички', count: users.length },
            { key: 'confirmed', label: 'Потвърдени', count: confirmedCount },
            { key: 'unconfirmed', label: 'Непотвърдени', count: unconfirmedCount },
          ].map((tab) => {
            const active = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label} ({tab.count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Success state */}
      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="text-emerald-600 hover:text-emerald-800"
            aria-label="Затвори"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Error state */}
      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium">
          {error}
        </div>
      )}

      {/* Warning state (fallback mode) */}
      {warning && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm font-medium">
          {warning}
        </div>
      )}

      {/* Loading */}
      {loading ? (
        <div className="py-20 text-center space-y-3">
          <div className="w-10 h-10 mx-auto rounded-full border-4 border-indigo-600 border-t-transparent animate-spin" />
          <p className="text-sm font-medium text-slate-500">Зареждане на потребителите...</p>
        </div>
      ) : filteredUsers.length === 0 ? (
        <Card className="py-16 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 mx-auto flex items-center justify-center">
            <Users className="w-6 h-6" />
          </div>
          <p className="text-sm font-semibold text-slate-700">
            {searchQuery || statusFilter !== 'all'
              ? 'Няма намерени потребители по зададените критерии'
              : 'Все още няма регистрирани потребители'}
          </p>
        </Card>
      ) : (
        /* Users Table */
        <Card className="overflow-hidden border-slate-200 shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200/80 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="py-3.5 px-4 sm:px-6">Потребител</th>
                  <th className="py-3.5 px-4 sm:px-6">Имейл и статус</th>
                  <th className="py-3.5 px-4 sm:px-6">Роля</th>
                  <th className="py-3.5 px-4 sm:px-6">Научени думи</th>
                  <th className="py-3.5 px-4 sm:px-6">Регистрация</th>
                  <th className="py-3.5 px-4 sm:px-6">Последен вход</th>
                  <th className="py-3.5 px-4 sm:px-6 text-right">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((u) => {
                  const isAdmin = u.role === 'admin';
                  const isConfirmed = Boolean(u.email_confirmed_at);
                  const initial = (u.display_name || u.username || 'U').charAt(0).toUpperCase();

                  return (
                    <tr key={u.id} className="hover:bg-slate-50/60 transition-colors">
                      {/* Name & Avatar */}
                      <td className="py-4 px-4 sm:px-6">
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-sm shrink-0 ${
                              isAdmin
                                ? 'bg-indigo-600 text-white'
                                : !isConfirmed && u.email
                                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                  : 'bg-slate-100 text-slate-700 border border-slate-200'
                            }`}
                          >
                            {initial}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 leading-tight truncate">
                              {u.display_name || u.username}
                            </p>
                            <p className="text-xs text-slate-400 font-mono mt-0.5 truncate">
                              @{u.username}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Email & Confirmation Status */}
                      <td className="py-4 px-4 sm:px-6">
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 text-slate-700 font-medium">
                            <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="font-mono text-xs sm:text-sm select-all">
                              {u.email || '—'}
                            </span>
                          </div>
                          {u.email && (
                            <div>
                              {isConfirmed ? (
                                <span
                                  title={`Потвърден на ${formatDate(u.email_confirmed_at)}`}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/70"
                                >
                                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                  Потвърден
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                                  <Clock className="w-3 h-3 text-amber-600" />
                                  Непотвърден
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Role */}
                      <td className="py-4 px-4 sm:px-6">
                        {isAdmin ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                            <ShieldCheck className="w-3 h-3 text-indigo-600" />
                            Admin
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700">
                            <UserCheck className="w-3 h-3 text-slate-500" />
                            Learner
                          </span>
                        )}
                      </td>

                      {/* Words Learned */}
                      <td className="py-4 px-4 sm:px-6">
                        <div className="flex items-center gap-1.5 font-bold text-slate-800">
                          <Award className="w-3.5 h-3.5 text-amber-500" />
                          <span>{u.words_learned ?? '—'}</span>
                        </div>
                      </td>

                      {/* Joined Date */}
                      <td className="py-4 px-4 sm:px-6 text-xs text-slate-500 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          <span>{formatDate(u.created_at)}</span>
                        </div>
                      </td>

                      {/* Last Sign In */}
                      <td className="py-4 px-4 sm:px-6 text-xs text-slate-500 whitespace-nowrap">
                        <span>{formatDate(u.last_sign_in_at)}</span>
                      </td>

                      {/* Actions */}
                      <td className="py-4 px-4 sm:px-6 text-right whitespace-nowrap">
                        {isAdmin ? (
                          <span className="text-xs text-slate-300">—</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setUserToDelete(u)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:text-rose-700 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition-colors"
                            title="Изтрий акаунта"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Изтрий</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Delete Confirmation Modal */}
      {userToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-user-modal-title"
        >
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-xl p-6 space-y-5">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h2
                  id="delete-user-modal-title"
                  className="text-lg font-bold text-slate-900 leading-snug"
                >
                  Изтриване на потребител?
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                  Това действие е необратимо и ще премахне акаунта и всички свързани данни от
                  базата.
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1 text-sm">
              <p className="font-bold text-slate-900 truncate">
                {userToDelete.display_name || userToDelete.username}{' '}
                <span className="font-mono text-xs font-normal text-slate-500">
                  (@{userToDelete.username})
                </span>
              </p>
              {userToDelete.email && (
                <p className="font-mono text-xs text-slate-600 truncate">{userToDelete.email}</p>
              )}
              <div className="pt-1">
                {userToDelete.email_confirmed_at ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/70">
                    <CheckCircle2 className="w-3 h-3" />
                    Потвърден имейл
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                    <Clock className="w-3 h-3" />
                    Непотвърден имейл
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setUserToDelete(null)}
                disabled={deleting}
              >
                Отказ
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="bg-rose-600 hover:bg-rose-700 text-white"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{deleting ? 'Изтриване...' : 'Изтрий акаунта'}</span>
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
