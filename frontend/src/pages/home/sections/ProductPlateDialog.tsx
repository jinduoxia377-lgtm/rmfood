/**
 * ProductPlateDialog — 系统界面图版的放大查看抽屉（Sprint 1）
 *
 * 为什么要有：三张界面实拍在格子里只有 346px 宽，读者看不清界面构成；
 * 但「放大」不能只是把图放大——那等于把截图里的示例数字当业务指标看。
 * 所以抽屉里除了大图，还并列三条**文字标注**（左导航 / 顶栏 / 主体区），
 * 用 HTML 列表说明「这块区域是什么功能」，不做图像热点、不读图里的数字。
 *
 * 无障碍（与首页步进器共用同一套键盘契约，不另造一套）：
 *   - role="dialog" + aria-modal + aria-labelledby（标题即图版名）；
 *   - 打开即聚焦关闭按钮；Esc 关闭；Tab / Shift+Tab 在抽屉内循环；
 *   - 关闭后焦点回到触发它的「放大查看」按钮（不是丢回 <body>）；
 *   - 打开时锁 body 滚动，关闭时恢复原值（不写死 ''）。
 *
 * 动效：只做透明度淡入，不做位移；reduced-motion 下无过渡。
 */
import { useEffect, useRef, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import './product-plate-dialog.css';

export interface ProductPlateDialogProps {
  src: string;
  name: string;
  alt: string;
  /** 主体区那一条标注（前两条「左导航 / 顶栏」是三张图共用的） */
  body: string;
  /** 0 起的图版序号，用于 01/02/03 */
  index: number;
  /** 触发按钮的 id，关闭时把焦点还给它 */
  triggerId: string;
  onClose: () => void;
}

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function ProductPlateDialog({
  src,
  name,
  alt,
  body,
  index,
  triggerId,
  onClose,
}: ProductPlateDialogProps) {
  const { t } = useTranslation();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  /* 打开：锁滚动 + 聚焦关闭按钮；关闭：恢复滚动 + 焦点归位。
     triggerId 变化时才重新归位，避免每次渲染都把焦点抢回按钮。 */
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = prevOverflow;
      document.getElementById(triggerId)?.focus();
    };
  }, [triggerId]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const panel = panelRef.current;
    if (!panel) return;
    const nodes = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (el) => el.offsetParent !== null || el === document.activeElement,
    );
    if (nodes.length === 0) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    const active = document.activeElement as HTMLElement | null;
    if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    } else if (event.shiftKey && (active === first || active === panel)) {
      event.preventDefault();
      last.focus();
    }
  };

  return createPortal(
    <div
      className="hp-plate-dialog"
      role="presentation"
      onClick={onClose}
      onKeyDown={onKeyDown}
    >
      <div
        ref={panelRef}
        className="hp-plate-dialog__panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="hp-plate-dialog-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="hp-plate-dialog__head">
          <span className="hp-plate-dialog__index" aria-hidden="true">
            {String(index + 1).padStart(2, '0')}
          </span>
          <h3 id="hp-plate-dialog-title" className="hp-plate-dialog__title">
            {name}
          </h3>
          <button
            ref={closeRef}
            type="button"
            className="hp-plate-dialog__close"
            onClick={onClose}
          >
            <X size={18} aria-hidden="true" />
            {t('pages.home.interface.dialogClose')}
          </button>
        </div>

        <img
          className="hp-plate-dialog__img"
          src={src}
          alt={alt}
          width={1530}
          height={918}
          decoding="async"
        />

        <div className="hp-plate-dialog__notes">
          <p className="hp-plate-dialog__notes-label">
            {t('pages.home.interface.notesLabel')}
          </p>
          <ol className="hp-plate-dialog__list">
            <li>
              <span aria-hidden="true">01</span>
              {t('pages.home.interface.notesNav')}
            </li>
            <li>
              <span aria-hidden="true">02</span>
              {t('pages.home.interface.notesBar')}
            </li>
            <li>
              <span aria-hidden="true">03</span>
              {body}
            </li>
          </ol>
        </div>
      </div>
    </div>,
    /* 必须挂到 body：首页各节有自己的 stacking context（节容器 + 固定顶栏 z-50），
       直接渲染在 section 里时 z-index:90 只在那个上下文内比较，
       实测 390 宽下抽屉头部会被固定顶栏盖住、遮罩也盖不住顶栏。
       portal 之后 fixed + z-index 才能对整页生效。 */
    document.body,
  );
}
