import React, { useMemo, useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { CheckSquare, Flag, MessageSquare, Paperclip, Plus } from 'lucide-react';
import {
  formatShortDate,
  isTaskOverdue,
  PRIORITY_META,
  TASK_COLUMNS,
  cn,
} from '../../lib/utils';
import type { TaskItem, TaskStatus } from '../../types/domain';
import { Avatar } from '../ui/Primitives';

export function KanbanBoard({
  tasks,
  onMoveTask,
  onSelectTask,
  onQuickAdd,
}: {
  tasks: TaskItem[];
  onMoveTask: (taskId: number, nextStatus: TaskStatus, nextPosition: number) => Promise<void>;
  onSelectTask: (taskId: number) => void;
  onQuickAdd: (status: TaskStatus) => void;
}) {
  const [activeId, setActiveId] = useState<number | null>(null);
  const [overStatus, setOverStatus] = useState<TaskStatus | null>(null);
  const columnRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const columns = useMemo(() => {
    const map = new Map<TaskStatus, TaskItem[]>();
    TASK_COLUMNS.forEach((c) => map.set(c.id, []));
    const sorted = [...tasks].sort((a, b) => a.position - b.position || a.id - b.id);
    for (const task of sorted) {
      map.get(task.status)?.push(task);
    }
    return map;
  }, [tasks]);

  const activeTask = useMemo(
    () => (activeId !== null ? tasks.find((t) => t.id === activeId) ?? null : null),
    [activeId, tasks],
  );

  const resolveColumnFromOver = (overId: string | number): TaskStatus | null => {
    const asStr = String(overId);
    if (asStr.startsWith('col:')) {
      return asStr.slice(4) as TaskStatus;
    }
    const overTask = tasks.find((t) => t.id === Number(overId));
    return overTask ? overTask.status : null;
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(Number(event.active.id));
  };

  const handleDragOver = (event: DragOverEvent) => {
    if (!event.over) {
      setOverStatus(null);
      return;
    }
    setOverStatus(resolveColumnFromOver(event.over.id));
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);
    setOverStatus(null);
    if (!over) return;

    const draggedId = Number(active.id);
    const draggedTask = tasks.find((t) => t.id === draggedId);
    if (!draggedTask) return;

    const targetStatus = resolveColumnFromOver(over.id);
    if (!targetStatus) return;

    const targetColTasks = (columns.get(targetStatus) ?? []).filter((t) => t.id !== draggedId);
    const overStr = String(over.id);

    let nextPosition = 1000;
    if (overStr.startsWith('col:') || targetColTasks.length === 0) {
      const last = targetColTasks[targetColTasks.length - 1];
      nextPosition = last ? last.position + 1000 : 1000;
    } else {
      const overTaskId = Number(over.id);
      const overIndex = targetColTasks.findIndex((t) => t.id === overTaskId);
      if (overIndex === -1) {
        const last = targetColTasks[targetColTasks.length - 1];
        nextPosition = last ? last.position + 1000 : 1000;
      } else {
        const prev = targetColTasks[overIndex - 1];
        const curr = targetColTasks[overIndex];
        if (!prev) {
          nextPosition = curr.position / 2;
        } else {
          nextPosition = (prev.position + curr.position) / 2;
        }
      }
    }

    if (draggedTask.status === targetStatus && Math.abs(draggedTask.position - nextPosition) < 0.001) {
      return;
    }

    await onMoveTask(draggedId, targetStatus, nextPosition);
  };

  const scrollToColumn = (status: TaskStatus) => {
    columnRefs.current[status]?.scrollIntoView({
      behavior: 'smooth',
      inline: 'center',
      block: 'nearest',
    });
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
    >
      {/* Mobile Quick Column Switcher */}
      <div className="flex md:hidden items-center gap-1.5 overflow-x-auto pb-3 -mx-1 px-1">
        {TASK_COLUMNS.map((col) => {
          const count = columns.get(col.id)?.length ?? 0;
          return (
            <button
              key={col.id}
              type="button"
              onClick={() => scrollToColumn(col.id)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
            >
              <span>{col.label}</span>
              <span className="font-mono text-slate-400 tabular-nums">{count}</span>
            </button>
          );
        })}
      </div>

      {/* Horizontal snap-scroll rail on mobile, responsive grid on tablet/desktop */}
      <div className="flex overflow-x-auto snap-x snap-mandatory gap-3 pb-4 md:grid md:grid-cols-3 xl:grid-cols-5 md:gap-4 md:overflow-visible md:pb-0 items-start">
        {TASK_COLUMNS.map((col) => {
          const colTasks = columns.get(col.id) ?? [];
          return (
            <div
              key={col.id}
              ref={(el) => {
                columnRefs.current[col.id] = el;
              }}
              className="w-[84vw] max-w-[330px] shrink-0 snap-center md:w-auto md:max-w-none"
            >
              <KanbanColumn
                id={col.id}
                label={col.label}
                tasks={colTasks}
                isOver={overStatus === col.id}
                onSelectTask={onSelectTask}
                onQuickAdd={() => onQuickAdd(col.id)}
              />
            </div>
          );
        })}
      </div>

      <DragOverlay>
        {activeTask ? <KanbanCardVisual task={activeTask} isOverlay /> : null}
      </DragOverlay>
    </DndContext>
  );
}

function KanbanColumn({
  id,
  label,
  tasks,
  isOver,
  onSelectTask,
  onQuickAdd,
}: {
  id: TaskStatus;
  label: string;
  tasks: TaskItem[];
  isOver: boolean;
  onSelectTask: (taskId: number) => void;
  onQuickAdd: () => void;
}) {
  const { setNodeRef } = useDroppable({ id: `col:${id}` });

  return (
    <div
      ref={setNodeRef}
      className={cn(
        'rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900/60 p-3 min-h-[380px] flex flex-col transition-colors',
        isOver && 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/20',
      )}
    >
      <div className="flex items-center justify-between gap-2 px-1 pb-3">
        <div className="flex items-center gap-2">
          <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">{label}</h3>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {tasks.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onQuickAdd}
          aria-label={`Add task to ${label}`}
          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-md text-slate-500 hover:bg-white hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>

      <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        <div className="space-y-2.5 flex-1">
          {tasks.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 py-8 px-3 text-center text-xs text-slate-400 dark:text-slate-500">
              Drop tasks here
            </div>
          ) : (
            tasks.map((task) => (
              <SortableKanbanCard
                key={task.id}
                task={task}
                onClick={() => onSelectTask(task.id)}
              />
            ))
          )}
        </div>
      </SortableContext>
    </div>
  );
}

function SortableKanbanCard({
  task,
  onClick,
}: {
  task: TaskItem;
  onClick: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
  });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.35 : 1,
  };

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      <KanbanCardVisual task={task} onClick={onClick} />
    </div>
  );
}

function KanbanCardVisual({
  task,
  onClick,
  isOverlay = false,
}: {
  task: TaskItem;
  onClick?: () => void;
  isOverlay?: boolean;
}) {
  const priority = PRIORITY_META[task.priority];
  const overdue = isTaskOverdue(task.dueDate, task.status);

  return (
    <div
      onClick={onClick}
      className={cn(
        'rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5 select-none cursor-grab active:cursor-grabbing hover:border-slate-300 dark:hover:border-slate-700 transition-colors',
        isOverlay && 'shadow-xl ring-1 ring-blue-500/40',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="font-mono text-[11px] text-slate-400 tabular-nums">#{task.id}</span>
        {task.isMilestone && (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
            <Flag className="h-3 w-3" />
            Milestone
          </span>
        )}
      </div>

      <h4 className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-snug">
        {task.title}
      </h4>

      <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className={cn('font-medium', priority.textClass)}>{priority.label}</span>
        {task.dueDate && (
          <>
            <span aria-hidden="true">·</span>
            <span
              className={cn(
                'font-mono tabular-nums',
                overdue && 'font-semibold text-red-600 dark:text-red-400',
              )}
            >
              {formatShortDate(task.dueDate)}
            </span>
          </>
        )}
        {task.tags.slice(0, 2).map((tag) => (
          <React.Fragment key={tag}>
            <span aria-hidden="true">·</span>
            <span>{tag}</span>
          </React.Fragment>
        ))}
      </div>

      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 text-[11px] font-mono text-slate-400 tabular-nums">
          {(task.subtaskCount ?? 0) > 0 && (
            <span className="inline-flex items-center gap-1">
              <CheckSquare className="h-3 w-3" />
              {task.completedSubtaskCount ?? 0}/{task.subtaskCount}
            </span>
          )}
          {(task.commentCount ?? 0) > 0 && (
            <span className="inline-flex items-center gap-1">
              <MessageSquare className="h-3 w-3" />
              {task.commentCount}
            </span>
          )}
          {(task.attachmentCount ?? 0) > 0 && (
            <span className="inline-flex items-center gap-1">
              <Paperclip className="h-3 w-3" />
              {task.attachmentCount}
            </span>
          )}
        </div>

        {task.assignee ? (
          <Avatar
            name={task.assignee.fullName || task.assignee.email}
            avatarUrl={task.assignee.avatarUrl}
            size="xs"
          />
        ) : (
          <span className="text-[11px] text-slate-400">Unassigned</span>
        )}
      </div>
    </div>
  );
}
