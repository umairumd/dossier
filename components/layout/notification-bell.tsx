"use client";

import { useState, useTransition, type ComponentType } from "react";
import Link from "next/link";
import { AlertTriangle, Archive, Briefcase, Award, Bell, BookOpen, BookOpenCheck, Cake, CalendarClock, CheckCircle, Clock, FileText, ListTodo, Megaphone, MessageSquare, MessagesSquare, PartyPopper, Scale, ThumbsUp, UserCheck, UserPen, UserPlus, UserX, Users, X, XCircle, AtSign, Pin } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import {
  clearAllNotifications,
  deleteNotification,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/actions/notifications";
import { resolveNotificationUrl } from "@/lib/notifications/link";
import type { Notification, NotificationType } from "@/types/notification";
import { cn } from "@/lib/utils";

export const TYPE_ICONS: Record<
  NotificationType,
  { Icon: ComponentType<{ className?: string }>; className: string }
> = {
  leave_approved: { Icon: CheckCircle, className: "text-ok" },
  leave_rejected: { Icon: XCircle, className: "text-danger" },
  report_deadline: { Icon: Clock, className: "text-warn" },
  employee_invited: { Icon: UserPlus, className: "text-info" },
  employee_onboarded: { Icon: UserCheck, className: "text-info" },
  attendance_fine: { Icon: AlertTriangle, className: "text-warn" },
  leave_request_submitted: { Icon: CalendarClock, className: "text-info" },
  shift_assigned: { Icon: Clock, className: "text-info" },
  template_assigned: { Icon: FileText, className: "text-info" },
  supervisor_assigned: { Icon: Users, className: "text-info" },
  employee_deactivated: { Icon: UserX, className: "text-warn" },
  employee_archived: { Icon: Archive, className: "text-warn" },
  birthday: { Icon: Cake, className: "text-pink-500" },
  report_commented: { Icon: MessageSquare, className: "text-info" },
  report_reaction: { Icon: ThumbsUp, className: "text-ok" },
  leave_balance_adjusted: { Icon: Scale, className: "text-leave" },
  team_report_commented: { Icon: MessagesSquare, className: "text-info" },
  profile_updated: { Icon: UserPen, className: "text-info" },
  handbook_published: { Icon: BookOpen, className: "text-info" },
  handbook_reminder: { Icon: BookOpenCheck, className: "text-warn" },
  item_awarded: { Icon: Award, className: "text-holiday" },
  birthday_wish: { Icon: PartyPopper, className: "text-pink-500" },
  notice_posted: { Icon: Megaphone, className: "text-info" },
  notice_acknowledged: { Icon: CheckCircle, className: "text-ok" },
  task_assigned: { Icon: ListTodo, className: "text-info" },
  task_commented: { Icon: MessageSquare, className: "text-info" },
  task_done: { Icon: CheckCircle, className: "text-ok" },
  task_due: { Icon: Clock, className: "text-warn" },
  client_assigned: { Icon: Briefcase, className: "text-info" },
  client_mention: { Icon: AtSign, className: "text-info" },
  client_rule: { Icon: Pin, className: "text-info" },
  client_briefing: { Icon: BookOpenCheck, className: "text-warn" },
};

export function NotificationBell({
  initialCount,
  initialNotifications,
}: {
  initialCount: number;
  initialNotifications: Notification[];
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState(initialNotifications);
  const [unreadCount, setUnreadCount] = useState(initialCount);
  const [syncedNotifications, setSyncedNotifications] = useState(initialNotifications);
  const [syncedCount, setSyncedCount] = useState(initialCount);
  const [, startTransition] = useTransition();

  if (syncedNotifications !== initialNotifications) {
    setSyncedNotifications(initialNotifications);
    setItems(initialNotifications);
  }
  if (syncedCount !== initialCount) {
    setSyncedCount(initialCount);
    setUnreadCount(initialCount);
  }

  // A row stays unread until it is opened (or "Mark all read"): opening the
  // bell only shows the list.
  const handleOpenRow = (id: string, wasUnread: boolean) => {
    setOpen(false);
    if (!wasUnread) return;
    const readAt = new Date().toISOString();
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read_at: readAt } : n)));
    setUnreadCount((prev) => Math.max(0, prev - 1));
    startTransition(async () => {
      await markNotificationRead(id);
    });
  };

  const handleMarkAllRead = () => {
    const readAt = new Date().toISOString();
    setItems((prev) => prev.map((n) => (n.read_at ? n : { ...n, read_at: readAt })));
    setUnreadCount(0);
    startTransition(async () => {
      await markAllNotificationsRead();
    });
  };

  const handleDelete = (id: string, wasUnread: boolean) => {
    setItems((prev) => prev.filter((n) => n.id !== id));
    if (wasUnread) {
      setUnreadCount((prev) => Math.max(0, prev - 1));
    }
    startTransition(async () => {
      await deleteNotification(id);
    });
  };

  const handleClearAll = () => {
    setItems([]);
    setUnreadCount(0);
    startTransition(async () => {
      await clearAllNotifications();
    });
  };

  const displayCount = unreadCount;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="relative text-foreground/70"
          aria-label="Notifications"
        >
          <Bell className="size-4" />
          {displayCount > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-medium text-primary-foreground">
              {displayCount > 9 ? "9+" : displayCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <p className="text-sm font-medium">Notifications</p>
          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="text-xs text-muted-foreground transition-colors hover:text-foreground"
              >
                Mark all read
              </button>
            )}
            {items.length > 0 && (
              <button
                type="button"
                onClick={handleClearAll}
                className="text-xs text-muted-foreground transition-colors hover:text-foreground"
              >
                Clear all
              </button>
            )}
          </div>
        </div>
        <div className="max-h-80 overflow-y-auto">
          {items.length === 0 ? (
            <EmptyState
              size="sm"
              icon={<Bell className="size-4" />}
              title="No notifications yet."
            />
          ) : (
            <div className="flex flex-col">
              {items.map((n) => {
                const icon = TYPE_ICONS[n.type];
                const Icon = icon?.Icon ?? Bell;
                const url = resolveNotificationUrl(
                  n.type,
                  n.entity_type,
                  n.entity_id,
                );
                const wasUnread = !n.read_at;

                const item = (
                  <div
                    className={cn(
                      "group relative flex gap-3 border-b border-border/50 px-4 py-3 last:border-0",
                      wasUnread && "bg-primary/5",
                      url &&
                        "cursor-pointer transition-colors hover:bg-accent/50",
                    )}
                  >
                    <Icon
                      className={cn(
                        "mt-0.5 h-4 w-4 shrink-0",
                        icon?.className ?? "text-muted-foreground",
                      )}
                    />
                    <div className="min-w-0 flex-1 pr-5">
                      <p className={cn("text-sm leading-snug", wasUnread ? "font-medium" : "text-foreground/80")}>
                        {wasUnread && <span className="mr-1.5 inline-block size-1.5 -translate-y-px rounded-full bg-primary" aria-label="Unread" />}
                        {n.title}
                      </p>
                      {n.body && (
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {n.body}
                        </p>
                      )}
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {formatDistanceToNow(new Date(n.created_at), {
                          addSuffix: true,
                        })}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label="Delete notification"
                      className="absolute right-2 top-2 rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100 focus-visible:opacity-100"
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        handleDelete(n.id, wasUnread);
                      }}
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                );

                if (url) {
                  return (
                    <Link
                      key={n.id}
                      href={url}
                      className="block"
                      onClick={() => handleOpenRow(n.id, wasUnread)}
                    >
                      {item}
                    </Link>
                  );
                }

                return (
                  <div
                    key={n.id}
                    role={wasUnread ? "button" : undefined}
                    tabIndex={wasUnread ? 0 : undefined}
                    onClick={() => (wasUnread ? handleOpenRow(n.id, true) : undefined)}
                    onKeyDown={(event) => {
                      if (wasUnread && (event.key === "Enter" || event.key === " ")) {
                        event.preventDefault();
                        handleOpenRow(n.id, true);
                      }
                    }}
                  >
                    {item}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
