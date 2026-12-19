/**
 * Self-owned settings form model and UI controls for `@spectershell/dsh-grid-panel`.
 *
 * Keeps the browser bundle independent of internal DSH Client packages while
 * matching DSH's theme tokens (`--dsw-alias-*`), accessibility contracts, and
 * staged `configForms` save semantics.
 */
import { createElement as h, useEffect, useRef } from 'react'
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react'

export interface SnapshotStore<S> {
  getSnapshot(): S
  subscribe(listener: () => void): () => void
  set(next: S): void
}

function createSnapshotStore<S>(initial: S): SnapshotStore<S> {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => value,
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    set(next) {
      if (Object.is(value, next)) return
      value = next
      for (const listener of listeners) listener()
    },
  }
}

export interface SettingsFormScopeSnapshot<T> {
  status: 'loading' | 'ready' | 'unavailable'
  value: T | undefined
  base: unknown
  user: unknown
  writable: boolean
  revision: number | undefined
}

export type SettingsFormPathOp =
  | { op: 'set'; path: readonly string[]; value: unknown }
  | { op: 'unset'; path: readonly string[] }

export interface SettingsFormScope<T> {
  getSnapshot(): SettingsFormScopeSnapshot<T>
  subscribe(listener: () => void): () => void
  mutate(ops: readonly SettingsFormPathOp[], expectedRevision?: number): Promise<boolean>
}

export type SettingsFieldWrite =
  | { kind: 'set'; value: unknown }
  | { kind: 'clear' }

export interface SettingsFieldSpec {
  field: string
  format: (value: unknown) => string
  parse: (text: string) => SettingsFieldWrite | undefined
}

export interface SettingsFieldState {
  text: string
  overridden: boolean
  invalid: boolean
}

export interface SettingsFormShell {
  available: boolean
  writable: boolean
  dirty: boolean
  invalid: boolean
  saving: boolean
  failed: boolean
}

export interface SettingsFormActions {
  edit: (field: string, text: string) => void
  resetField: (field: string) => void
  save: () => void
  discard: () => void
}

type StagedEdit =
  | { kind: 'edit'; text: string; pending: boolean; seenValue?: unknown; seenUserHas?: boolean }
  | { kind: 'reset' }

interface PlannedWrite {
  field: string
  op?: SettingsFormPathOp
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readField(record: unknown, field: string): unknown {
  return isRecord(record) ? record[field] : undefined
}

function hasField(record: unknown, field: string): boolean {
  return isRecord(record) && Object.prototype.hasOwnProperty.call(record, field)
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    return a.every((item, index) => deepEqual(item, b[index]))
  }
  const aObj = a as Record<string, unknown>
  const bObj = b as Record<string, unknown>
  const aKeys = Object.keys(aObj)
  const bKeys = Object.keys(bObj)
  if (aKeys.length !== bKeys.length) return false
  return aKeys.every(key => Object.prototype.hasOwnProperty.call(bObj, key) && deepEqual(aObj[key], bObj[key]))
}

export function settingsNumberField(field: string): SettingsFieldSpec {
  return {
    field,
    format: value => typeof value === 'number' ? String(value) : '',
    parse: (text) => {
      const trimmed = text.trim()
      if (trimmed === '') return { kind: 'clear' }
      const parsed = Number(trimmed)
      return Number.isFinite(parsed) ? { kind: 'set', value: parsed } : undefined
    },
  }
}

export class SettingsFormModel<T> {
  private readonly scope: SettingsFormScope<T>
  private readonly specs: Map<string, SettingsFieldSpec>
  private readonly staged = new Map<string, StagedEdit>()
  private readonly listeners = new Set<() => void>()
  private baseline: SettingsFormScopeSnapshot<T> | undefined
  private readonly unsubscribe: () => void
  private saving = false
  private failed = false

  constructor(
    scope: SettingsFormScope<T>,
    specs: SettingsFieldSpec[],
  ) {
    this.scope = scope
    this.specs = new Map(specs.map(spec => [spec.field, spec]))
    this.unsubscribe = scope.subscribe(() => {
      this.reconcile()
      this.publish()
    })
  }

  bind<S>(project: () => S): SnapshotStore<S> {
    const store = createSnapshotStore(project())
    this.listeners.add(() => { store.set(project()) })
    return store
  }

  shell(): SettingsFormShell {
    const snapshot = this.scope.getSnapshot()
    const plan = this.plan()
    return {
      available: snapshot.status === 'ready',
      writable: snapshot.writable,
      dirty: plan.length > 0,
      invalid: plan.some(item => item.op === undefined),
      saving: this.saving,
      failed: this.failed,
    }
  }

  field(field: string): SettingsFieldState {
    const staged = this.staged.get(field)
    const spec = this.spec(field)
    const snapshot = this.scope.getSnapshot()
    if (staged === undefined) {
      return { text: spec.format(readField(snapshot.value, field)), overridden: hasField(snapshot.user, field), invalid: false }
    }
    if (staged.kind === 'reset') {
      return { text: spec.format(readField(snapshot.base, field)), overridden: false, invalid: false }
    }
    const write = spec.parse(staged.text)
    if (write === undefined) {
      return { text: staged.text, overridden: hasField(snapshot.user, field), invalid: true }
    }
    if (write.kind === 'clear') {
      return { text: staged.text, overridden: false, invalid: false }
    }
    const userHas = hasField(snapshot.user, field)
    const effective = readField(snapshot.value, field)
    return {
      text: staged.text,
      overridden: userHas || !deepEqual(write.value, effective),
      invalid: false,
    }
  }

  actions(): SettingsFormActions {
    return {
      edit: (field, text) => { this.stage(field, { kind: 'edit', text }) },
      resetField: (field) => { this.stage(field, { kind: 'reset' }) },
      save: () => { void this.save() },
      discard: () => {
        if (this.staged.size === 0 && !this.failed) return
        this.staged.clear()
        this.baseline = undefined
        this.failed = false
        this.publish()
      },
    }
  }

  async save(): Promise<void> {
    const snapshot = this.scope.getSnapshot()
    const plan = this.plan()
    if (!plan.length || this.saving || snapshot.status !== 'ready' || !snapshot.writable
      || plan.some(item => item.op === undefined)) return
    const submitted = new Map(this.staged)
    const revision = this.baseline?.revision ?? snapshot.revision
    this.saving = true
    this.failed = false
    this.publish()
    try {
      const ops = plan.flatMap(item => item.op === undefined ? [] : [item.op])
      const landed = !ops.length || await this.scope.mutate(ops, revision)
      if (landed) {
        for (const [key, entry] of submitted) {
          if (this.staged.get(key) === entry) this.staged.delete(key)
        }
        if (this.staged.size === 0) this.baseline = undefined
      }
      this.failed = !landed
    } catch {
      this.failed = true
    } finally {
      this.saving = false
      this.reconcile()
      this.publish()
    }
  }

  dispose(): void {
    this.unsubscribe()
    this.listeners.clear()
    this.staged.clear()
    this.baseline = undefined
  }

  private planField(field: string, staged: StagedEdit, snapshot: SettingsFormScopeSnapshot<T>): PlannedWrite | undefined {
    const spec = this.spec(field)
    const userHas = hasField(snapshot.user, field)
    if (staged.kind === 'reset') {
      return userHas ? { field, op: { op: 'unset', path: [field] } } : undefined
    }
    if (!staged.pending) return undefined
    const write = spec.parse(staged.text)
    if (write === undefined) return { field }
    if (write.kind === 'clear') {
      return userHas ? { field, op: { op: 'unset', path: [field] } } : undefined
    }
    if (deepEqual(write.value, readField(snapshot.value, field))) return undefined
    return { field, op: { op: 'set', path: [field], value: write.value } }
  }

  private plan(): PlannedWrite[] {
    const snapshot = this.scope.getSnapshot()
    const plan: PlannedWrite[] = []
    for (const [field, staged] of this.staged) {
      const planned = this.planField(field, staged, snapshot)
      if (planned !== undefined) plan.push(planned)
    }
    return plan
  }

  private reconcile(): void {
    if (this.saving) return
    const snapshot = this.scope.getSnapshot()
    if (snapshot.status !== 'ready') return
    for (const [field, entry] of [...this.staged]) {
      const spec = this.specs.get(field)
      if (!spec) continue
      if (entry.kind === 'edit' && !entry.pending) {
        if (!deepEqual(readField(snapshot.value, field), entry.seenValue)
          || hasField(snapshot.user, field) !== entry.seenUserHas) {
          this.staged.delete(field)
        }
        continue
      }
      if (this.planField(field, entry, snapshot) === undefined) {
        if (entry.kind === 'reset' || entry.text === spec.format(readField(snapshot.value, field))) {
          this.staged.delete(field)
        } else {
          this.staged.set(field, {
            kind: 'edit',
            text: entry.text,
            pending: false,
            seenValue: readField(snapshot.value, field),
            seenUserHas: hasField(snapshot.user, field),
          })
        }
      }
    }
    if (this.plan().length === 0) this.baseline = undefined
  }

  private stage(field: string, edit: { kind: 'edit'; text: string } | { kind: 'reset' }): void {
    if (this.saving) return
    const snapshot = this.scope.getSnapshot()
    const spec = this.spec(field)
    const probe: StagedEdit = edit.kind === 'reset' ? edit : { kind: 'edit', text: edit.text, pending: true }
    const planned = this.planField(field, probe, snapshot)
    const exactMatch = edit.kind === 'reset'
      ? !hasField(snapshot.user, field)
      : planned === undefined && edit.text === spec.format(readField(snapshot.value, field))
    if (exactMatch) {
      this.staged.delete(field)
    } else if (edit.kind === 'edit' && planned === undefined) {
      this.staged.set(field, {
        kind: 'edit',
        text: edit.text,
        pending: false,
        seenValue: readField(snapshot.value, field),
        seenUserHas: hasField(snapshot.user, field),
      })
    } else {
      this.staged.set(field, probe)
    }
    if (this.plan().length === 0) {
      this.baseline = undefined
    } else if (this.baseline === undefined && snapshot.status === 'ready') {
      this.baseline = snapshot
    }
    this.failed = false
    this.publish()
  }

  private spec(field: string): SettingsFieldSpec {
    const spec = this.specs.get(field)
    if (spec === undefined) throw new Error(`plugin card has no field ${field}`)
    return spec
  }

  private publish(): void {
    for (const listener of [...this.listeners]) listener()
  }
}

export const UI_PRIMITIVES_STYLE = `
.dsh-grid-panel-ui-form { display: flex; flex-direction: column; }
.dsh-grid-panel-ui-status { margin: 0 0 12px; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-tertiary); }
.dsh-grid-panel-ui-footer { display: flex; align-items: center; gap: 8px; padding-top: 16px; }
.dsh-grid-panel-ui-failed { flex: 1; min-width: 0; margin: 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-error, var(--dsw-alias-state-error-primary)); }
.dsh-grid-panel-ui-save { appearance: none; border: 1px solid transparent; border-radius: var(--dsw-radius-md); padding: 5px 14px; font: inherit; font-size: 13px; line-height: 1.5; cursor: pointer; background: var(--dsw-alias-label-primary); color: var(--dsw-alias-bg-layer-3); }
.dsh-grid-panel-ui-save:disabled { opacity: 0.4; cursor: default; }
.dsh-grid-panel-ui-save:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 1px; }
.dsh-grid-panel-ui-field { display: flex; flex-direction: column; gap: 6px; padding: 12px 0; }
.dsh-grid-panel-ui-field + .dsh-grid-panel-ui-field { border-top: 0.5px solid var(--dsw-alias-border-l2); }
.dsh-grid-panel-ui-head { display: flex; align-items: center; gap: 8px; }
.dsh-grid-panel-ui-label-group { display: flex; align-items: center; gap: 4px; flex: 1; min-width: 0; }
.dsh-grid-panel-ui-label { flex: 0 1 auto; min-width: 0; font-size: 13px; font-weight: 500; line-height: 1.5; color: var(--dsw-alias-label-primary); }
.dsh-grid-panel-ui-badges { display: inline-flex; align-items: center; gap: 8px; }
.dsh-grid-panel-ui-tag { display: inline-flex; align-items: center; border-radius: 999px; corner-shape: round; padding: 1px 8px; font-size: 11px; line-height: 17px; font-weight: 500; white-space: nowrap; background: var(--dsw-alias-bg-module-platform); color: var(--dsw-alias-label-secondary); }
.dsh-grid-panel-ui-reset { border: none; background: none; padding: 0; font: inherit; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); cursor: pointer; }
@media (hover: hover) { .dsh-grid-panel-ui-reset:hover:not(:disabled) { color: var(--dsw-alias-label-primary); } }
.dsh-grid-panel-ui-reset:disabled { cursor: default; }
.dsh-grid-panel-ui-input { height: 34px; padding: 0 12px; border: 0.5px solid var(--dsw-alias-border-l4); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-3); font: inherit; font-size: 13px; line-height: 1.5; color: var(--dsw-alias-label-primary); }
.dsh-grid-panel-ui-input:focus-visible { outline: none; border-color: var(--dsw-alias-state-business-primary); }
.dsh-grid-panel-ui-input:disabled { color: var(--dsw-alias-label-tertiary); cursor: default; }
.dsh-grid-panel-ui-input[aria-invalid='true'] { border-color: var(--dsw-alias-state-error-primary); }
.dsh-grid-panel-ui-hint { margin: 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-tertiary); }
.dsh-grid-panel-ui-invalid { margin: 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-state-error-primary); }
.dsh-grid-panel-ui-seg { position: relative; display: inline-grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 2px; padding: 4px; border-radius: var(--dsw-radius-md); background: var(--dsw-alias-interactive-bg-hover); }
.dsh-grid-panel-ui-seg-ind { position: absolute; top: 4px; left: 4px; width: calc((100% - 8px - 2px * (var(--dsh-segment-count) - 1)) / var(--dsh-segment-count)); height: calc(100% - 8px); border: 0; border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-1); box-shadow: var(--dsw-elevation-soft); transform: translateX(calc(var(--dsh-segment-index) * (100% + 2px))); transition: transform 160ms ease; pointer-events: none; }
.dsh-grid-panel-ui-seg-tab { box-sizing: border-box; position: relative; z-index: 1; height: 28px; padding: 0 16px; border: 0; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 13px; line-height: 20px; font-weight: 500; white-space: nowrap; cursor: pointer; transition: color 120ms ease; }
.dsh-grid-panel-ui-seg-tab[aria-selected='true'] { color: var(--dsw-alias-label-primary); }
@media (hover: hover) { .dsh-grid-panel-ui-seg-tab:hover:not(:disabled) { color: var(--dsw-alias-label-primary); } }
.dsh-grid-panel-ui-seg-tab:disabled { cursor: default; opacity: 0.4; }
.dsh-grid-panel-ui-seg-tab:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: -2px; }
@media (prefers-reduced-motion: reduce) { .dsh-grid-panel-ui-seg-ind, .dsh-grid-panel-ui-seg-tab { transition: none; } }
`

export interface SettingsFormLabels {
  unavailable: string
  readOnly: string
  saveFailed: string
  save: string
  saving: string
}

export function SettingsForm(props: {
  labels: SettingsFormLabels
  state: SettingsFormShell
  onSave: () => void
  onDiscard: () => void
  children?: ReactNode
}) {
  const { state, labels } = props
  const discard = useRef(props.onDiscard)
  discard.current = props.onDiscard
  useEffect(() => () => { discard.current() }, [])
  if (!state.available) {
    return h('div', null, [
      h('style', { key: 'ui-style' }, UI_PRIMITIVES_STYLE),
      h('p', { key: 'unavail', className: 'dsh-grid-panel-ui-status', role: 'status' }, labels.unavailable),
    ])
  }
  const blocked = !state.writable || !state.dirty || state.invalid || state.saving
  return h('div', { className: 'dsh-grid-panel-ui-form' }, [
    h('style', { key: 'ui-style' }, UI_PRIMITIVES_STYLE),
    !state.writable ? h('p', { key: 'ro', className: 'dsh-grid-panel-ui-status', role: 'status' }, labels.readOnly) : null,
    props.children,
    h('div', { key: 'footer', className: 'dsh-grid-panel-ui-footer' }, [
      state.failed ? h('p', { key: 'failed', className: 'dsh-grid-panel-ui-failed', role: 'status' }, labels.saveFailed) : null,
      h('button', {
        key: 'save',
        type: 'button',
        className: 'dsh-grid-panel-ui-save',
        disabled: blocked,
        onClick: props.onSave,
      }, state.saving ? labels.saving : labels.save),
    ]),
  ])
}

export function SettingsValueField(props: {
  id: string
  label: string
  hint?: string
  text: string
  overridden: boolean
  invalid: boolean
  overriddenLabel: string
  resetLabel: string
  invalidLabel: string
  disabled: boolean
  numeric?: boolean
  placeholder?: string
  onEdit: (text: string) => void
  onReset: () => void
}) {
  const messageId = `${props.id}-message`
  const hasMessage = props.invalid || Boolean(props.hint)
  return h('div', { className: 'dsh-grid-panel-ui-field' }, [
    h('div', { key: 'head', className: 'dsh-grid-panel-ui-head' }, [
      h('div', { key: 'lg', className: 'dsh-grid-panel-ui-label-group' }, [
        h('label', { key: 'l', className: 'dsh-grid-panel-ui-label', htmlFor: props.id }, props.label),
      ]),
      props.overridden
        ? h('span', { key: 'badges', className: 'dsh-grid-panel-ui-badges' }, [
          h('span', { key: 'tag', className: 'dsh-grid-panel-ui-tag' }, props.overriddenLabel),
          h('button', {
            key: 'reset',
            type: 'button',
            className: 'dsh-grid-panel-ui-reset',
            disabled: props.disabled,
            onClick: props.onReset,
          }, props.resetLabel),
        ])
        : null,
    ]),
    h('input', {
      key: 'input',
      id: props.id,
      className: 'dsh-grid-panel-ui-input',
      type: 'text',
      ...(props.numeric === true ? { inputMode: 'numeric' as const } : {}),
      ...(props.invalid ? { 'aria-invalid': true } : {}),
      'aria-describedby': hasMessage ? messageId : undefined,
      value: props.text,
      placeholder: props.placeholder ?? '',
      disabled: props.disabled,
      onChange: (event: { target: { value: string } }) => { props.onEdit(event.target.value) },
    }),
    hasMessage
      ? h('p', {
        key: 'msg',
        id: messageId,
        className: props.invalid ? 'dsh-grid-panel-ui-invalid' : 'dsh-grid-panel-ui-hint',
      }, props.invalid ? props.invalidLabel : props.hint)
      : null,
  ])
}

export interface SegmentedControlOption<Value extends string> {
  value: Value
  label: string
  disabled?: boolean
  title?: string
}

type WalkKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'Home' | 'End'

function isWalkKey(key: string): key is WalkKey {
  return key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown'
    || key === 'Home' || key === 'End'
}

function walk<Value extends string>(
  options: readonly SegmentedControlOption<Value>[],
  from: number,
  key: WalkKey,
): SegmentedControlOption<Value> | undefined {
  const enabled = options.filter(option => option.disabled !== true)
  if (key === 'Home') return enabled[0]
  if (key === 'End') return enabled[enabled.length - 1]
  const step = key === 'ArrowRight' || key === 'ArrowDown' ? 1 : -1
  const count = options.length
  for (let offset = 1; offset < count; offset += 1) {
    const candidate = options[((from + step * offset) % count + count) % count]
    if (candidate !== undefined && candidate.disabled !== true) return candidate
  }
  return undefined
}

export function SegmentedControl<Value extends string>({
  id, value, options, onChange, label, disabled = false, className,
}: {
  id: string
  value: Value
  options: readonly SegmentedControlOption<Value>[]
  onChange: (next: Value) => void
  label: string
  disabled?: boolean
  className?: string | undefined
}) {
  const list = useRef<HTMLDivElement>(null)
  const selected = options.findIndex(option => option.value === value)
  const focusableIndex = selected >= 0 && options[selected]?.disabled !== true
    ? selected
    : options.findIndex(option => option.disabled !== true)

  useEffect(() => {
    const root = list.current
    if (root === null) return
    if (!root.contains(document.activeElement)) return
    root.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')?.focus()
  }, [value])

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number): void => {
    if (disabled || !isWalkKey(event.key)) return
    event.preventDefault()
    const target = walk(options, index, event.key)
    if (target !== undefined && target.value !== value) onChange(target.value)
  }

  const indicator = {
    '--dsh-segment-count': String(Math.max(options.length, 1)),
    '--dsh-segment-index': String(selected < 0 ? 0 : selected),
  } as CSSProperties

  return h('div', {
    ref: list,
    role: 'tablist',
    'aria-label': label,
    className: className ? `dsh-grid-panel-ui-seg ${className}` : 'dsh-grid-panel-ui-seg',
    style: indicator,
  }, [
    selected >= 0 ? h('span', { key: 'ind', 'aria-hidden': 'true', className: 'dsh-grid-panel-ui-seg-ind' }) : null,
    ...options.map((option, index) => {
      const active = option.value === value
      const tabDisabled = disabled || option.disabled === true
      return h('button', {
        key: option.value,
        id: `${id}-${option.value}`,
        type: 'button',
        role: 'tab',
        'aria-selected': active,
        tabIndex: !tabDisabled && index === focusableIndex ? 0 : -1,
        disabled: tabDisabled,
        title: option.title,
        className: 'dsh-grid-panel-ui-seg-tab',
        onClick: () => { if (!tabDisabled && !active) onChange(option.value) },
        onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => { onKeyDown(event, index) },
      }, option.label)
    }),
  ])
}
