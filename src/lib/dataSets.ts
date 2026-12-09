// Every demo data set, and which one a fresh visit starts with.

import { helpdeskData, type DataSet } from "./data";
import type { DeckSlide } from "./deck";
import { googleData } from "./googleData";

export const dataSets: DataSet[] = [googleData, helpdeskData];

/** What a first visit shows. Saves from before data sets existed are the help desk. */
export const defaultDataSet = googleData.id;

export function getDataSet(id: string | undefined): DataSet {
  return dataSets.find((d) => d.id === id) ?? helpdeskData;
}

/** Every set's demo deck plans by training id (ids are unique across sets). */
export const allSampleDecks: Record<string, DeckSlide[]> = Object.assign({}, ...dataSets.map((d) => d.decks));
