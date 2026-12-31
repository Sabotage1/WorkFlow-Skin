import type { ReaPrimeApi } from "../api/reaprime";
import type { BeanBatch } from "../api/types";
import { bagBatchExtras, buildBag, type Bag } from "./bags";

function dateOnlyToIsoDateTime(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? `${trimmed}T00:00:00Z` : trimmed;
}

export async function createBag(api: ReaPrimeApi, bag: Bag) {
  const bean = await api.createBean({
    roaster: bag.roaster?.trim() ?? "",
    name: bag.bean?.trim() ?? "",
    country: bag.country?.trim() || undefined,
    region: bag.region?.trim() || undefined,
    processing: bag.process?.trim() || undefined,
    notes: bag.notes?.trim() || undefined
  });

  let saved: Bag;
  try {
    const batch = await api.createBatch(bean.id, {
      roastDate: dateOnlyToIsoDateTime(bag.roastDate),
      roastLevel: bag.roastLevel?.trim() || undefined,
      notes: bag.notes?.trim() || undefined,
      extras: bagBatchExtras(bag)
    });
    saved = buildBag(bean, batch);
  } catch (error) {
    try {
      await api.deleteBean(bean.id);
    } catch {
      throw new Error(`Could not save bag: batch creation failed; cleanup also failed. ${(error instanceof Error ? error.message : String(error))}`);
    }
    throw new Error(`Could not save bag: batch creation failed. ${(error instanceof Error ? error.message : String(error))}`);
  }

  return saved;
}

export async function updateStoredBag(api: ReaPrimeApi, bag: Bag, existing: Bag, batch?: BeanBatch) {
  const beanPatch = {
    roaster: bag.roaster !== existing.roaster ? bag.roaster?.trim() ?? "" : undefined,
    name: bag.bean !== existing.bean ? bag.bean?.trim() ?? "" : undefined,
    country: bag.country !== existing.country ? bag.country?.trim() || null : undefined,
    region: bag.region !== existing.region ? bag.region?.trim() || null : undefined,
    processing: bag.process !== existing.process ? bag.process?.trim() || null : undefined,
    notes: bag.notes !== existing.notes ? bag.notes?.trim() || null : undefined
  };
  const batchPatch = {
    roastDate: bag.roastDate !== existing.roastDate ? dateOnlyToIsoDateTime(bag.roastDate) ?? null : undefined,
    roastLevel: bag.roastLevel !== existing.roastLevel ? bag.roastLevel?.trim() || null : undefined,
    notes: bag.notes !== existing.notes ? bag.notes?.trim() || null : undefined,
    extras: bag.name !== existing.name || bag.icon !== existing.icon || bag.photo !== existing.photo
      ? bagBatchExtras(bag, batch?.extras ?? {}) : undefined
  };
  await Promise.all([
    Object.values(beanPatch).some((field) => field !== undefined) ? api.updateBean(bag.beanId, beanPatch) : undefined,
    Object.values(batchPatch).some((field) => field !== undefined) ? api.updateBatch(bag.id, batchPatch) : undefined
  ]);
}

export async function readBags(api: ReaPrimeApi) {
  const beans = (await api.listBeans()).filter((bean) => !bean.archived);
  if (!beans.length) return { bags: [], batches: [] };
  const allBatches = await api.listAllBatches();
  const batches = Array.isArray(allBatches) ? allBatches : (await Promise.all(beans.map((bean) => api.listBatches(bean.id)))).flat();
  const beanById = new Map(beans.map((bean) => [bean.id, bean]));
  const bags = batches.flatMap((batch) => {
    const bean = beanById.get(batch.beanId);
    return bean && !batch.archived ? [buildBag(bean, batch)] : [];
  });
  return { bags, batches };
}
