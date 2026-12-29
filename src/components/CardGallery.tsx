"use client";

import { JSX } from "react";

export interface GroupOptions<T> {
  groupLabels: string[];
  defaultGroupLabel: string;
  groupFunc: (item: T) => string;
}

interface CardGalleryProps<T> {
  items: T[];
  renderItem: (item: T) => JSX.Element;
  groups?: GroupOptions<T>;
}

export default function CardGallery<T extends { id: string }>(
  props: CardGalleryProps<T>
) {
  const { items, renderItem, groups } = props;

  if (!groups) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6 mt-6">
        {items.map((item: T) => (
          <div key={item.id}>{renderItem(item)}</div>
        ))}
      </div>
    );
  }

  const { groupLabels, defaultGroupLabel, groupFunc } = groups;
  const itemGroups: { [groupLabel: string]: T[] } = {};
  items.forEach((item: T) => {
    let label = groupFunc(item);
    if (groupLabels.indexOf(label) === -1) {
      label = defaultGroupLabel;
    }
    itemGroups[label] = itemGroups[label] || [];
    itemGroups[label].push(item);
  });

  return (
    <div className="mt-6 space-y-8">
      {[...groupLabels, defaultGroupLabel].map(
        (label: string) =>
          itemGroups[label] && (
            <div key={label}>
              <h2 className="text-xl font-lato text-camp-primary mb-4">
                {label}
              </h2>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                {itemGroups[label].map((item: T) => (
                  <div key={item.id}>{renderItem(item)}</div>
                ))}
              </div>
            </div>
          )
      )}
    </div>
  );
}
