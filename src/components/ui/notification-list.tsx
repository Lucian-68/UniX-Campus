import { Bell, ChevronDown, ChevronUp, X } from "lucide-react";
import { useState } from "react";

export type AppNotification = {
  id: string;
  kind: "course" | "task";
  title: string;
  body: string;
  detail?: string[];
  unread?: boolean;
  actionLabel?: string;
  onOpen?: () => void;
};

export function NotificationList({
  items,
  enabled,
  onToggle,
  onClear,
}: {
  items: AppNotification[];
  enabled: boolean;
  onToggle: () => void;
  onClear: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const unreadCount = items.filter((item) => item.unread !== false).length;

  return (
    <section className="notification-feed" aria-label="校园通知动态">
      <div className="notification-feed-head">
        <div>
          <div className="notice-title">
            <Bell size={16} aria-hidden="true" />
            <span>校园动态</span>
            {enabled && unreadCount > 0 && (
              <span className="notification-count" aria-label={`${unreadCount} 条未读通知`}>
                {unreadCount}
              </span>
            )}
          </div>
          <p>{enabled ? "课程与待处理事项会集中显示在这里。" : "动态提醒已关闭。"}</p>
        </div>
        <button
          type="button"
          className={`switch ${enabled ? "on" : ""}`}
          onClick={onToggle}
          aria-pressed={enabled}
          aria-label={enabled ? "关闭动态提醒" : "开启动态提醒"}
        >
          <span />
        </button>
      </div>

      {enabled && items.length > 0 && (
        <div className="notification-list">
          {items.map((item) => {
            const isExpanded = expanded === item.id;
            return (
              <article className={`notification-item ${item.unread === false ? "read" : ""}`} key={item.id}>
                <span className={`notification-dot ${item.kind}`} aria-hidden="true" />
                <div className="notification-item-main">
                  <strong>{item.title}</strong>
                  <p>{item.body}</p>
                  {isExpanded && item.detail && item.detail.length > 0 && (
                    <ul className="notification-detail-list">
                      {item.detail.map((line) => <li key={line}>{line}</li>)}
                    </ul>
                  )}
                </div>
                <div className="notification-actions">
                  <button
                    type="button"
                    className="notification-action-button"
                    onClick={() => {
                      if (item.detail?.length) setExpanded(isExpanded ? null : item.id);
                      item.onOpen?.();
                    }}
                  >
                    {item.actionLabel || (item.detail?.length ? "查看详情" : "打开")}
                  </button>
                  {item.detail && item.detail.length > 0 && (
                    <button
                      type="button"
                      className="notification-icon-action"
                      onClick={() => setExpanded(isExpanded ? null : item.id)}
                      aria-label={isExpanded ? "收起通知详情" : "展开通知详情"}
                      title={isExpanded ? "收起详情" : "展开详情"}
                    >
                      {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    </button>
                  )}
                  <button
                    type="button"
                    className="notification-icon-action notification-dismiss"
                    onClick={() => onClear(item.id)}
                    aria-label={`清除 ${item.title}`}
                    title="清除通知"
                  >
                    <X size={14} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {enabled && items.length === 0 && <p className="notification-empty">今天没有需要处理的动态。</p>}
    </section>
  );
}

export default NotificationList;
