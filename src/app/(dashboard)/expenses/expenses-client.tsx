'use client';

import { useErrorToast } from '@/hooks/use-error-toast';
import { toast } from 'sonner';
import { PageHeader } from '@/components/ui/kit';
import { useState, useTransition } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Plus,
  Receipt,
  Calendar,
  Trash2,
  ChevronLeft,
  ChevronRight,
  TrendingDown,
  Tag,
  X,
  FileText,
  Pencil,
  CreditCard,
  Download,
} from 'lucide-react';
import type { Expense, ExpenseCategory, UserRole } from '@/lib/types';
import { formatPKR, toRupees } from '@/lib/types';
import { createExpense, updateExpense, deleteExpense, createExpenseCategory } from './actions';
import { hasPermission } from '@/lib/permissions';
import { ConfirmationDialog } from '@/components/ui/confirmation-dialog';
import { exportToCSV } from '@/lib/export-csv';
import { StatCard } from '@/components/ui/stat-card';

interface ExpensesClientProps {
  expenses: (Expense & { category?: ExpenseCategory | null })[];
  categories: ExpenseCategory[];
  userRole: UserRole;
  todayTotal: number;
  monthTotal: number;
  totalCount: number;
  currentPage: number;
  totalPages: number;
  selectedCategory: string;
}

export function ExpensesClient({
  expenses,
  categories,
  userRole,
  todayTotal,
  monthTotal,
  totalCount,
  currentPage,
  totalPages,
  selectedCategory,
}: ExpensesClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  // Big-button bar deep link: ?action=add opens the add form (adjusted during render)
  const searchParams = useSearchParams();
  const actionParam = searchParams.get('action');
  const [handledAction, setHandledAction] = useState<string | null>(null);
  if (actionParam !== handledAction) {
    setHandledAction(actionParam);
    if (actionParam === 'add') setIsAddModalOpen(true);
  }
  const closeAddModal = () => {
    setIsAddModalOpen(false);
    if (actionParam) router.replace('/expenses', { scroll: false });
  };
  const [isAddCatModalOpen, setIsAddCatModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [expenseToEdit, setExpenseToEdit] = useState<(Expense & { category?: ExpenseCategory | null }) | null>(null);
  const [expenseToDelete, setExpenseToDelete] = useState<(Expense & { category?: ExpenseCategory | null }) | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  useErrorToast(formError);

  const canCreate = hasPermission(userRole, 'expenses:create');
  const canManage = userRole === 'shop_owner' || userRole === 'manager';

  function handleFilterCategory(catId: string) {
    const params = new URLSearchParams();
    if (catId) params.set('category', catId);
    params.set('page', '1');
    router.push(`/expenses?${params.toString()}`);
  }

  function handlePageChange(newPage: number) {
    const params = new URLSearchParams();
    if (selectedCategory) params.set('category', selectedCategory);
    params.set('page', String(newPage));
    router.push(`/expenses?${params.toString()}`);
  }

  async function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    const formData = new FormData(e.currentTarget);

    startTransition(async () => {
      const res = await createExpense(formData);
      if (res.error) {
        setFormError(res.error);
      } else {
        closeAddModal();
        toast.success('Expense saved', { description: 'خرچہ درج ہو گیا' });
        router.refresh();
      }
    });
  }

  async function handleUpdate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    const formData = new FormData(e.currentTarget);

    startTransition(async () => {
      const res = await updateExpense(formData);
      if (res.error) {
        setFormError(res.error);
      } else {
        setExpenseToEdit(null);
        toast.success('Expense updated', { description: 'خرچہ تبدیل ہو گیا' });
        router.refresh();
      }
    });
  }

  async function handleQuickAddCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!newCatName.trim()) return;

    startTransition(async () => {
      const res = await createExpenseCategory(newCatName.trim());
      if (res.error) {
        toast.error(res.error);
      } else {
        setNewCatName('');
        setIsAddCatModalOpen(false);
        toast.success('Category added');
        router.refresh();
      }
    });
  }

  async function executeDelete(expense: Expense & { category?: ExpenseCategory | null }) {
    startTransition(async () => {
      const res = await deleteExpense(expense.id);
      if (res.error) {
        toast.error(res.error);
      } else {
        setExpenseToDelete(null);
        toast.success('Expense deleted', { description: 'خرچہ ہٹا دیا گیا' });
        router.refresh();
      }
    });
  }

  const handleExportCSV = () => {
    const headers = [
      'Expense ID',
      'Date',
      'Category',
      'Amount (PKR)',
      'Payment Method',
      'Description',
      'Notes',
    ];
    const rows = expenses.map((e) => [
      e.id.substring(0, 8),
      e.expense_date,
      e.category?.name || 'Uncategorized',
      Math.round(e.amount / 100),
      e.payment_method?.toUpperCase() || 'CASH',
      e.description || '',
      e.notes || '',
    ]);
    exportToCSV('expenses_report', headers, rows);
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header */}
      <PageHeader
        title="Shop Expenses"
        ur="دکان کے خرچے"
        icon={CreditCard}
        tone="rose"
        description={<>Track day-to-day shop operating costs, rent, utilities, food, and staff allowances.</>}
        actions={
        <>
          <button
            type="button"
            onClick={handleExportCSV}
            className="btn btn-outline"
          >
            <Download className="h-4 w-4 text-emerald-600" />
            <span>Export CSV</span>
          </button>

          {canCreate && (
            <>
              <button
                onClick={() => setIsAddCatModalOpen(true)}
                className="btn btn-outline"
              >
                <Tag className="h-4 w-4" />
                New Category
              </button>
              <button
                onClick={() => {
                  setFormError(null);
                  setIsAddModalOpen(true);
                }}
                className="btn btn-primary"
              >
                <Plus className="h-4 w-4" />
                Record Expense
              </button>
            </>
          )}
        </>
      }
      />

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 [&>*:last-child:nth-child(odd)]:col-span-2 sm:[&>*:last-child:nth-child(odd)]:col-span-1">
        <StatCard
          title="Today's Expenses"
          ur="آج کے خرچے"
          value={formatPKR(todayTotal)}
          subtitle="Outflow recorded today"
          icon={Calendar}
          color="amber"
          urduDetail="آج کے دن دکان سے کتنا خرچہ ہوا ہے (چائے، کھانا، بجلی، پیٹرول وغیرہ)۔"
        />

        <StatCard
          title="This Month's Expenses"
          ur="اس مہینے کے خرچے"
          value={formatPKR(monthTotal)}
          subtitle="Total overhead for current month"
          icon={TrendingDown}
          color="rose"
          urduDetail="اس پورے مہینے میں دکان کے کل کتنے اخراجات ہو چکے ہیں۔"
        />

        <StatCard
          title="Expense Entries"
          ur="خرچوں کی تعداد"
          value={totalCount}
          subtitle="Logged expense records"
          icon={Receipt}
          color="blue"
          urduDetail="اب تک کتنی خرچہ پرچیاں (اخراجات کے ریکارڈ) سسٹم میں درج ہو چکے ہیں۔"
        />
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => handleFilterCategory('')}
          className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
            !selectedCategory
              ? 'bg-primary text-primary-foreground shadow-xs'
              : 'border border-border bg-card text-slate-800 dark:text-slate-200 hover:border-primary/50'
          }`}
        >
          All Categories
        </button>
        {categories.map((cat) => (
          <button
            key={cat.id}
            onClick={() => handleFilterCategory(cat.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
              selectedCategory === cat.id
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'border border-border bg-card text-slate-800 dark:text-slate-200 hover:border-primary/50'
            }`}
          >
            {cat.name}
          </button>
        ))}
      </div>

      {/* Expenses Table */}
      {expenses.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/50 p-12 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
            <Receipt className="h-6 w-6 text-muted-foreground" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-foreground">No expenses recorded</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {selectedCategory ? 'No expenses match this category filter.' : 'Keep track of bills and petty cash easily.'}
          </p>
          {canCreate && !selectedCategory && (
            <button
              onClick={() => {
                setFormError(null);
                setIsAddModalOpen(true);
              }}
              className="btn btn-primary mt-4"
            >
              <Plus className="h-4 w-4" />
              Record First Expense
            </button>
          )}
        </div>
      ) : (
        <div className="panel overflow-hidden">
          {/* Phone: card list */}
          <ul className="divide-y divide-border sm:hidden">
            {expenses.map((expense) => (
              <li key={expense.id} className="flex items-start gap-3 p-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-600 dark:bg-rose-950/70 dark:text-rose-300">
                  <CreditCard className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-foreground">{expense.category?.name || 'General'}</p>
                  <p className="truncate text-sm text-muted-foreground">{expense.description || expense.notes || 'No description'}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {expense.expense_date} · {(expense.payment_method || 'cash').replace('_', ' ')}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="font-mono text-base font-bold text-rose-600 dark:text-rose-400">−{formatPKR(expense.amount)}</span>
                  {canManage && (
                    <div className="flex">
                      <button
                        onClick={() => {
                          setFormError(null);
                          setExpenseToEdit(expense);
                        }}
                        className="icon-btn"
                        aria-label="Edit expense"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button onClick={() => setExpenseToDelete(expense)} className="icon-btn hover:!text-rose-600" aria-label="Delete expense">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>

          <div className="hidden overflow-x-auto sm:block">
            <table className="sf-table">
              <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Category</th>
                  <th className="px-4 py-3 font-semibold">Description</th>
                  <th className="px-4 py-3 font-semibold">Method</th>
                  <th className="px-4 py-3 font-semibold text-right">Amount</th>
                  {canManage && <th className="px-4 py-3 font-semibold text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {expenses.map((expense) => (
                  <tr key={expense.id} className="transition-colors hover:bg-muted/30">
                    <td className="px-4 py-3.5 font-mono text-xs text-muted-foreground whitespace-nowrap">
                      {expense.expense_date}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="inline-flex items-center rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-foreground">
                        {expense.category?.name || 'General'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-foreground">
                      <div className="space-y-0.5">
                        {expense.description ? (
                          <div className="flex items-center gap-1.5 font-medium">
                            <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                            <span>{expense.description}</span>
                          </div>
                        ) : (
                          <span className="text-muted-foreground/50">—</span>
                        )}
                        {expense.notes && (
                          <div className="text-[11px] text-muted-foreground pl-5">
                            Note: {expense.notes}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs">
                      <span className="inline-flex items-center gap-1 rounded bg-muted/60 px-2 py-0.5 font-mono text-[11px] text-muted-foreground uppercase">
                        <CreditCard className="h-3 w-3" />
                        {expense.payment_method?.replace('_', ' ') || 'cash'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right font-semibold text-rose-600 dark:text-rose-400 font-mono">
                      -{formatPKR(expense.amount)}
                    </td>
                    {canManage && (
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => {
                              setFormError(null);
                              setExpenseToEdit(expense);
                            }}
                            className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                            title="Edit Expense"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => setExpenseToDelete(expense)}
                            className="rounded p-1.5 text-muted-foreground hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30 transition-colors"
                            title="Delete Expense"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted-foreground">
              <span>
                Page {currentPage} of {totalPages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  disabled={currentPage <= 1}
                  onClick={() => handlePageChange(currentPage - 1)}
                  className="inline-flex items-center gap-1 rounded border border-border px-2.5 py-1 font-medium hover:bg-muted disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" /> Previous
                </button>
                <button
                  disabled={currentPage >= totalPages}
                  onClick={() => handlePageChange(currentPage + 1)}
                  className="inline-flex items-center gap-1 rounded border border-border px-2.5 py-1 font-medium hover:bg-muted disabled:opacity-40"
                >
                  Next <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Record Expense Modal */}
      {isAddModalOpen && (
        <div className="sheet-backdrop">
          <div className="sheet sm:max-w-md p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h2 className="text-lg font-bold text-foreground">Record Expense</h2>
              <button
                onClick={() => closeAddModal()}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {formError && (
              <div className="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-400">
                {formError}
              </div>
            )}

            <form onSubmit={handleCreate} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">
                  Amount (PKR) <span className="text-rose-500">*</span>
                </label>
                <input autoFocus
                  type="number"
                  name="amount"
                  min="1"
                  step="any"
                  required
                  placeholder="e.g. 1500"
                  className="field font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">
                  Category
                </label>
                <select
                  name="category_id"
                  className="field"
                >
                  <option value="">General / Uncategorized</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1">
                    Date <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    name="expense_date"
                    required
                    defaultValue={new Date().toISOString().split('T')[0]}
                    className="field"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1">
                    Payment Method
                  </label>
                  <select
                    name="payment_method"
                    defaultValue="cash"
                    className="field"
                  >
                    <option value="cash">Cash</option>
                    <option value="easypaisa">EasyPaisa</option>
                    <option value="jazzcash">JazzCash</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">
                  Description
                </label>
                <input
                  type="text"
                  name="description"
                  placeholder="e.g. Tea & snacks, Electricity bill, Cleaning..."
                  className="field"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">
                  Optional Notes
                </label>
                <textarea
                  name="notes"
                  rows={2}
                  placeholder="e.g. Bill reference # 491823, paid to landlord..."
                  className="field"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => closeAddModal()}
                  className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {isPending ? 'Saving...' : 'Record Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Expense Modal */}
      {expenseToEdit && (
        <div className="sheet-backdrop">
          <div className="sheet sm:max-w-md p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h2 className="text-lg font-bold text-foreground">Edit Expense</h2>
              <button
                onClick={() => setExpenseToEdit(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {formError && (
              <div className="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-400">
                {formError}
              </div>
            )}

            <form onSubmit={handleUpdate} className="mt-4 space-y-4">
              <input type="hidden" name="id" value={expenseToEdit.id} />

              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">
                  Amount (PKR) <span className="text-rose-500">*</span>
                </label>
                <input autoFocus
                  type="number"
                  name="amount"
                  min="1"
                  step="any"
                  required
                  defaultValue={toRupees(expenseToEdit.amount)}
                  className="field font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">
                  Category
                </label>
                <select
                  name="category_id"
                  defaultValue={expenseToEdit.category_id || ''}
                  className="field"
                >
                  <option value="">General / Uncategorized</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1">
                    Date <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    name="expense_date"
                    required
                    defaultValue={expenseToEdit.expense_date}
                    className="field"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1">
                    Payment Method
                  </label>
                  <select
                    name="payment_method"
                    defaultValue={expenseToEdit.payment_method || 'cash'}
                    className="field"
                  >
                    <option value="cash">Cash</option>
                    <option value="easypaisa">EasyPaisa</option>
                    <option value="jazzcash">JazzCash</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">
                  Description
                </label>
                <input
                  type="text"
                  name="description"
                  defaultValue={expenseToEdit.description || ''}
                  placeholder="e.g. Tea & snacks, Electricity bill..."
                  className="field"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">
                  Optional Notes
                </label>
                <textarea
                  name="notes"
                  rows={2}
                  defaultValue={expenseToEdit.notes || ''}
                  placeholder="e.g. Additional remarks or receipt voucher..."
                  className="field"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setExpenseToEdit(null)}
                  className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {isPending ? 'Updating...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Add Category Modal */}
      {isAddCatModalOpen && (
        <div className="sheet-backdrop">
          <div className="sheet sm:max-w-sm p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h2 className="text-base font-bold text-foreground">New Expense Category</h2>
              <button
                onClick={() => setIsAddCatModalOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleQuickAddCategory} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">
                  Category Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  required
                  placeholder="e.g. Utilities, Tea & Food, Rent"
                  className="field"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddCatModalOpen(false)}
                  className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending || !newCatName.trim()}
                  className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {isPending ? 'Creating...' : 'Create'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Dialog for Expense Deletion */}
      <ConfirmationDialog
        open={!!expenseToDelete}
        onClose={() => setExpenseToDelete(null)}
        onConfirm={() => {
          if (expenseToDelete) executeDelete(expenseToDelete);
        }}
        title="Delete Expense Record?"
        description={`Are you sure you want to delete this expense record of ${expenseToDelete ? formatPKR(expenseToDelete.amount) : ''} (${expenseToDelete?.category?.name || 'General'})? This will be removed from financial outflow totals.`}
        confirmLabel="Delete Expense"
        variant="danger"
        loading={isPending}
      />
    </div>
  );
}
