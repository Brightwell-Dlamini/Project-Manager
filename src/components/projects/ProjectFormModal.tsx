import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api';
import type { Profile, Project, ProjectStatus } from '../../types/domain';
import { Button, Input, Modal, Select, Textarea } from '../ui/Primitives';

const DEPARTMENTS = ['IT', 'Product', 'Design', 'Operations', 'Marketing', 'Finance', 'Leadership'];

type ClientOption = { id: number; name: string; company: string | null };

export function ProjectFormModal({
  open,
  onClose,
  team,
  editingProject,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  team: Profile[];
  editingProject?: Project | null;
  onSaved: (project: Project) => void;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [department, setDepartment] = useState('IT');
  const [status, setStatus] = useState<ProjectStatus>('active');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [primaryClientId, setPrimaryClientId] = useState<string>('');
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [selectedMemberIds, setSelectedMemberIds] = useState<number[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    void (async () => {
      try {
        const res = await apiFetch<{ clients: ClientOption[] }>('/api/finance/clients');
        setClients(
          (res.clients ?? []).map((c) => ({
            id: c.id,
            name: c.name,
            company: c.company ?? null,
          })),
        );
      } catch {
        setClients([]);
      }
    })();
    if (editingProject) {
      setTitle(editingProject.title);
      setDescription(editingProject.description ?? '');
      setDepartment(editingProject.department);
      setStatus(editingProject.status);
      setStartDate(editingProject.startDate ?? '');
      setEndDate(editingProject.endDate ?? '');
      setPrimaryClientId(
        editingProject.primaryClientId != null ? String(editingProject.primaryClientId) : '',
      );
      setSelectedMemberIds(editingProject.members?.map((m) => m.userId) ?? []);
    } else {
      setTitle('');
      setDescription('');
      setDepartment('IT');
      setStatus('active');
      setStartDate('');
      setEndDate('');
      setPrimaryClientId('');
      setSelectedMemberIds([]);
    }
  }, [open, editingProject]);

  const toggleMember = (id: number) => {
    setSelectedMemberIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const clientPayload = primaryClientId ? Number(primaryClientId) : null;

    try {
      if (editingProject) {
        const res = await apiFetch<{ project: Project }>(`/api/projects/${editingProject.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title,
            description: description || null,
            department,
            status,
            startDate: startDate || null,
            endDate: endDate || null,
            primaryClientId: clientPayload,
          }),
        });
        onSaved(res.project);
      } else {
        const res = await apiFetch<{ project: Project }>('/api/projects', {
          method: 'POST',
          body: JSON.stringify({
            title,
            description: description || null,
            department,
            status,
            startDate: startDate || null,
            endDate: endDate || null,
            primaryClientId: clientPayload,
            memberIds: selectedMemberIds,
          }),
        });
        onSaved(res.project);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save project');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingProject ? 'Edit Project' : 'Create Company Project'}
      description={
        editingProject
          ? 'Update project scope, client, status, or schedule.'
          : 'Set up a project workspace, optional client, and initial teammates.'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
            Project Title
          </label>
          <Input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Q1 Customer Portal Redesign"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
            Description
          </label>
          <Textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Key objectives, deliverables, and scope..."
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
            Primary client
          </label>
          <Select value={primaryClientId} onChange={(e) => setPrimaryClientId(e.target.value)}>
            <option value="">No client (internal project)</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.company ? ` — ${c.company}` : ''}
              </option>
            ))}
          </Select>
          <p className="mt-1 text-[11px] text-stone-500 dark:text-stone-400">
            Billing party this work is for. Create clients under Finance → Clients first.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
              Department
            </label>
            <Select value={department} onChange={(e) => setDepartment(e.target.value)}>
              {!DEPARTMENTS.includes(department) && department && (
                <option value={department}>{department}</option>
              )}
              {DEPARTMENTS.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
              Status
            </label>
            <Select
              value={status}
              onChange={(e) => setStatus(e.target.value as ProjectStatus)}
            >
              <option value="active">Active</option>
              <option value="on_hold">On Hold</option>
              <option value="completed">Completed</option>
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
              Start Date
            </label>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
              Target End Date
            </label>
            <Input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
        </div>

        {!editingProject && team.length > 0 && (
          <div>
            <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
              Assign Team Members
            </label>
            <div className="max-h-36 overflow-y-auto rounded-lg border border-stone-200/80 dark:border-stone-800 divide-y divide-stone-100 dark:divide-stone-800/80">
              {team
                .filter((u) => u.isActive)
                .map((member) => (
                  <label
                    key={member.id}
                    className="flex items-center justify-between px-3 py-2 text-xs hover:bg-stone-50 dark:hover:bg-stone-800/40 cursor-pointer"
                  >
                    <span className="text-stone-900 dark:text-stone-100 font-medium">
                      {member.fullName || member.email}
                      <span className="ml-2 text-stone-500 dark:text-stone-400 font-normal">
                        {member.department}
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      checked={selectedMemberIds.includes(member.id)}
                      onChange={() => toggleMember(member.id)}
                      className="h-4 w-4 rounded border-stone-300 dark:border-stone-700 accent-[#C59436] text-[#C59436] focus:ring-[#C59436]"
                    />
                  </label>
                ))}
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Saving...' : editingProject ? 'Save Changes' : 'Create Project'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
