import { compareHu } from '@/domain/collate';
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Page } from '@/app/shell';
import { useCanEdit, useGarage, useRun } from '@/data/hooks';
import type { Category, FieldDef, Tag } from '@/domain/types';
import { newId } from '@/lib/util';
import { COLORS, ItemIcon } from '@/ui/icons';
import { Badge, Button, Card, Empty, Field, Input, Row, Segmented } from '@/ui/kit';
import { confirmDialog, Sheet } from '@/ui/sheet';
import { CategorySelect, ColorPicker, IconPicker } from './pickers';

type Edit =
  | { kind: 'category'; v: Omit<Category, 'version'> & { version: number } }
  | { kind: 'tag'; v: Tag }
  | { kind: 'field'; v: FieldDef };
export function ClassifyPage() {
  const { inv } = useGarage();
  const run = useRun();
  const canEdit = useCanEdit();
  const [tab, setTab] = useState<'category' | 'tag' | 'field'>('category');
  const [edit, setEdit] = useState<Edit | null>(null);
  const [remove, setRemove] = useState<Category | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const { categories, tags, fields, items } = inv.data;
  const used = (c: Category) => items.filter((i) => i.category_id === c.id).length;
  const move = (c: Category, d: -1 | 1) => {
    const sib = categories
      .filter((x) => x.parent_id === c.parent_id)
      .sort((a, b) => a.position - b.position || compareHu(a.name, b.name));
    const i = sib.findIndex((x) => x.id === c.id);
    const o = sib[i + d];
    if (!o) return;
    [sib[i], sib[i + d]] = [o, c];
    void run({ type: 'category.reorder', payload: { ids: sib.map((x) => x.id) } });
  };
  const create = () => {
    const base = { id: newId(), name: '', version: 0 };
    if (tab === 'category')
      setEdit({
        kind: tab,
        v: {
          ...base,
          parent_id: null,
          icon: 'tag',
          color: COLORS[categories.length % COLORS.length]!,
          position: categories.length + 1,
        },
      });
    else if (tab === 'tag')
      setEdit({ kind: tab, v: { ...base, color: COLORS[tags.length % COLORS.length]! } });
    else setEdit({ kind: tab, v: { ...base, category_id: null, position: fields.length + 1 } });
  };
  const save = async () => {
    if (!edit) return;
    const { version: base_version, ...p } = edit.v;
    const ok = await run(
      { type: `${edit.kind}.save`, payload: { ...p, base_version } } as Parameters<typeof run>[0],
      'Mentve',
    );
    if (ok) setEdit(null);
  };
  const drop = async (x: Tag | FieldDef, kind: 'tag' | 'field') => {
    const n = items.filter((i) => (kind === 'tag' ? i.tag_ids.includes(x.id) : x.id in i.custom)).length;
    if (
      await confirmDialog({
        title: `Törlöd: ${x.name}?`,
        text: n ? `${n} tárgyról is lekerül.` : undefined,
        confirm: 'Törlés',
        danger: true,
      })
    )
      await run({ type: `${kind}.delete`, payload: { id: x.id } }, 'Törölve');
  };
  return (
    <Page
      title="Besorolás"
      actions={
        canEdit && (
          <Button variant="primary" onClick={create}>
            <Plus aria-hidden />
            Új
          </Button>
        )
      }
    >
      <Segmented
        label="Besorolás"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'category', label: 'Kategóriák' },
          { value: 'tag', label: 'Címkék' },
          { value: 'field', label: 'Egyedi mezők' },
        ]}
      />
      <Card className="p-2">
        {tab === 'category' &&
          inv.categoryTree().map(({ category: c, depth }) => (
            <Row
              key={c.id}
              className={depth ? 'pl-10' : ''}
              icon={<ItemIcon name={c.icon} color={c.color} />}
              title={c.name}
              sub={`${used(c)} tárgy`}
              right={
                canEdit && (
                  <span className="flex">
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`${c.name} feljebb`}
                      onClick={() => move(c, -1)}
                    >
                      <ArrowUp className="size-4" aria-hidden />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`${c.name} lejjebb`}
                      onClick={() => move(c, 1)}
                    >
                      <ArrowDown className="size-4" aria-hidden />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`${c.name} szerkesztése`}
                      onClick={() => setEdit({ kind: 'category', v: c })}
                    >
                      <Pencil className="size-4" aria-hidden />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`${c.name} törlése`}
                      onClick={() => {
                        setRemove(c);
                        setTarget(null);
                      }}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </Button>
                  </span>
                )
              }
            />
          ))}
        {tab === 'tag' &&
          [...tags]
            .sort((a, b) => compareHu(a.name, b.name))
            .map((x) => (
              <Row
                key={x.id}
                icon={<span aria-hidden className="size-5 rounded-full" style={{ background: x.color }} />}
                title={x.name}
                sub={`${items.filter((i) => i.tag_ids.includes(x.id)).length} tárgy`}
                right={
                  canEdit && (
                    <span className="flex">
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`${x.name} szerkesztése`}
                        onClick={() => setEdit({ kind: 'tag', v: x })}
                      >
                        <Pencil className="size-4" aria-hidden />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`${x.name} törlése`}
                        onClick={() => void drop(x, 'tag')}
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </Button>
                    </span>
                  )
                }
              />
            ))}
        {tab === 'field' &&
          [...fields]
            .sort((a, b) => a.position - b.position)
            .map((x) => (
              <Row
                key={x.id}
                title={x.name}
                sub={x.category_id ? inv.categoryName(x.category_id) : 'Minden kategóriánál'}
                right={
                  canEdit && (
                    <span className="flex">
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`${x.name} szerkesztése`}
                        onClick={() => setEdit({ kind: 'field', v: x })}
                      >
                        <Pencil className="size-4" aria-hidden />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`${x.name} törlése`}
                        onClick={() => void drop(x, 'field')}
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </Button>
                    </span>
                  )
                }
              />
            ))}
        {tab === 'tag' && !tags.length && (
          <Empty title="Még nincs címke">
            <p>A címkék több tárgyon is használhatók, pl. „kemping” vagy „eladó”.</p>
          </Empty>
        )}
        {tab === 'field' && !fields.length && (
          <Empty title="Még nincs egyedi mező">
            <p>Egyszerű szöveges adat a tárgyakon, akár csak egy kategóriánál, pl. „Menetméret”.</p>
          </Empty>
        )}
      </Card>
      <Sheet
        open={edit !== null}
        onClose={() => setEdit(null)}
        title={edit?.v.version ? 'Szerkesztés' : 'Új elem'}
        footer={
          <Button block variant="primary" disabled={!edit?.v.name.trim()} onClick={() => void save()}>
            Mentés
          </Button>
        }
      >
        {edit && (
          <div className="space-y-4">
            <Field label="Név">
              {(a) => (
                <Input
                  {...a}
                  autoFocus
                  maxLength={edit.kind === 'tag' ? 40 : 60}
                  value={edit.v.name}
                  onChange={(e) => setEdit({ ...edit, v: { ...edit.v, name: e.target.value } } as Edit)}
                />
              )}
            </Field>
            {edit.kind === 'category' && (
              <Field label="Főkategória" hint="Legfeljebb két szint lehet.">
                {(a) => (
                  <select
                    id={a.id}
                    disabled={categories.some((c) => c.parent_id === edit.v.id)}
                    className="min-h-11 w-full rounded-xl border border-line bg-bg px-3"
                    value={edit.v.parent_id ?? ''}
                    onChange={(e) =>
                      setEdit({ ...edit, v: { ...edit.v, parent_id: e.target.value || null } })
                    }
                  >
                    <option value="">Ez egy főkategória</option>
                    {categories
                      .filter((c) => !c.parent_id && c.id !== edit.v.id)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                )}
              </Field>
            )}
            {edit.kind === 'field' && (
              <Field label="Melyik kategóriánál?">
                {(a) => (
                  <CategorySelect
                    id={a.id}
                    allLabel="Mindegyiknél"
                    value={edit.v.category_id}
                    onChange={(c) => setEdit({ ...edit, v: { ...edit.v, category_id: c } })}
                  />
                )}
              </Field>
            )}
            {edit.kind !== 'field' && (
              <ColorPicker
                label="Szín"
                value={edit.v.color}
                onChange={(color) => setEdit({ ...edit, v: { ...edit.v, color } } as Edit)}
              />
            )}
            {edit.kind === 'category' && (
              <IconPicker
                label="Ikon"
                value={edit.v.icon}
                color={edit.v.color}
                onChange={(icon) => setEdit({ ...edit, v: { ...edit.v, icon } })}
              />
            )}
          </div>
        )}
      </Sheet>
      <Sheet
        open={remove !== null}
        onClose={() => setRemove(null)}
        title={`${remove?.name ?? ''} törlése`}
        snap="half"
        footer={
          <Button
            block
            variant="danger"
            disabled={target === remove?.id}
            onClick={async () => {
              if (
                remove &&
                (await run(
                  { type: 'category.delete', payload: { id: remove.id, reassign_to: target } },
                  'Kategória törölve',
                ))
              )
                setRemove(null);
            }}
          >
            Törlés és átsorolás
          </Button>
        }
      >
        {remove && (
          <div className="space-y-4">
            <p className="text-muted">
              <Badge>{used(remove)} tárgy</Badge> kerül át a kiválasztott kategóriába. Az alkategóriák
              főkategóriává válnak, a csak ide tartozó egyedi mezők törlődnek.
            </p>
            <Field label="Átsorolás ide">
              {(a) => <CategorySelect id={a.id} value={target} onChange={setTarget} />}
            </Field>
          </div>
        )}
      </Sheet>
    </Page>
  );
}
