import React from "react";
import { Text, View, StyleSheet } from "@react-pdf/renderer";
import {
  BundleActivity,
  ProgramArea,
  BundleSectionSchedule,
} from "@/types/scheduling/schedulingTypes";
import { groupBy } from "@/utils/data/groupBy";
import { toRecord } from "@/utils/data/toRecord";
import { getBlockIndexFromNum, getBlocksInOrder } from "@/types/scheduling/schedulingUtils";

// ---------- Styles ----------
const styles = StyleSheet.create({
  page: {
    padding: 20,
    fontSize: 9,
    fontFamily: "Helvetica",
  },
  title: {
    fontSize: 18,
    textAlign: "center",
    marginBottom: 20,
    fontWeight: "bold",
    color: "#333",
  },
  table: {
    borderStyle: "solid",
    borderWidth: 1,
    borderColor: "#000",
    borderRightWidth: 0,
    borderBottomWidth: 0,
    marginBottom: 0,
    alignSelf: "flex-start",
  },
  row: {
    flexDirection: "row",
    minHeight: 40,
    flexWrap: "nowrap",
    alignSelf: "flex-start",
  },
  cell: {
    width: 60,
    flexGrow: 0,
    flexBasis: 60,
    borderStyle: "solid",
    borderColor: "#000",
    borderRightWidth: 1,
    borderBottomWidth: 1,
    padding: 4,
    minHeight: 40,
    justifyContent: "center",
    alignItems: "center",
    flexWrap: "wrap",
    overflow: "hidden",
  },
  blockCell: {
    width: 80,
    flexGrow: 0,
    flexBasis: 80,
    borderStyle: "solid",
    borderColor: "#000",
    borderRightWidth: 1,
    borderBottomWidth: 1,
    padding: 4,
    minHeight: 40,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#f8f9fa",
  },
  headerCell: {
    display: "flex",
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#b8b8b8",
    fontWeight: "bold",
    textAlign: "center",
    fontSize: 8,
    color: "#495057",
  },
  blockLabel: {
    fontWeight: "bold",
    textAlign: "center",
    fontSize: 8,
    color: "#495057",
    backgroundColor: "#b8b8b8",
  },
  activityText: {
    fontSize: 5,
    textAlign: "center",
    lineHeight: 1.1,
    wordWrap: "normal",
    maxWidth: "100%",
    hyphens: "none",
    marginBottom: 1,
    whiteSpace: "pre-line",
    overflowWrap: "normal",
    wordBreak: "normal",
  },
  emptyCell: {
    backgroundColor: "#f8f9fa",
  },
  tableContainer: {
    marginBottom: 0,
  },
});

// ---------- Props ----------
interface ProgramAreaGridProps {
  schedule: BundleSectionSchedule;
  programAreas: ProgramArea[];
  sectionName: string;
}

// ---------- Component ----------
export default function ProgramAreaGrid({
  schedule,
  programAreas,
  sectionName,
}: ProgramAreaGridProps) {
  // Taken from the schedule, so activities whose area has no document still get a column
  const sortedProgramAreaIds = [
    ...new Set(
      Object.values(schedule.blocks).flatMap((block) =>
        Object.values(block.activities).map((a) => a.programAreaId),
      ),
    ),
  ].sort((a, b) => a.localeCompare(b));
  const programAreasById: Partial<Record<string, ProgramArea>> = toRecord(programAreas, (a) => a.id);

  const blocks = getBlocksInOrder(schedule.blocks);

  // Split areas into chunks for multiple tables (max 8 areas per table to fit on page)
  const maxAreasPerTable = 8;
  const areaChunks = [];
  for (let i = 0; i < sortedProgramAreaIds.length; i += maxAreasPerTable) {
    areaChunks.push(sortedProgramAreaIds.slice(i, i + maxAreasPerTable));
  }

  // Helper function to render activity text
  const renderActivityText = (activity: BundleActivity, key: number) => {
    return (
      <View
        key={key}
        style={{
          marginBottom: 0,
          width: "100%",
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: 1,
          paddingVertical: 0.5,
        }}
      >
        <Text style={styles.activityText}>
          {`${activity.name} (${activity.ageGroup})`}
        </Text>
      </View>
    );
  };

  // Helper function to render a single table
  const renderTable = (areaIds: string[], tableIndex: number) => (
    <View
      key={tableIndex}
      style={[
        styles.tableContainer,
        tableIndex < areaChunks.length - 1 ? { marginBottom: 20 } : {},
      ]}
    >
      <View style={styles.table}>
        {/* Table Header */}
        <View style={styles.row}>
          <View style={[styles.blockCell, styles.headerCell]}>
            <Text>BLOCKS</Text>
          </View>
          {areaIds.map((areaId) => {
            const areaName = programAreasById[areaId]?.name;
            return (
              <View key={areaId} style={[styles.cell, styles.headerCell]}>
                <Text>{areaName ? `${areaName} (${areaId})` : areaId}</Text>
              </View>
            );
          })}
        </View>

        {/* Table Rows */}
        {blocks.map(([blockId, block], i) => {
          const blockActivitiesByProgramArea = groupBy(
            Object.values(block.activities),
            (a) => a.programAreaId,
          );

          return (
            <View key={blockId} style={styles.row}>
              {/* Block Label */}
              <View style={[styles.blockCell, styles.blockLabel]}>
                <Text>{`BLOCK ${getBlockIndexFromNum(i)}`}</Text>
              </View>

              {/* Area Cells */}
              {areaIds.map((areaId) => {
                const activities = blockActivitiesByProgramArea[areaId] ?? [];
                return (
                  <View
                    key={`${blockId}-${areaId}`}
                    style={activities.length > 0 ? styles.cell : [styles.cell, styles.emptyCell]}
                  >
                    {activities.map(renderActivityText)}
                  </View>
                );
              })}
            </View>
          );
        })}
      </View>
    </View>
  );

  return (
    <View style={styles.page}>
      <Text style={styles.title}>{sectionName} Program Area Grid</Text>
      {areaChunks.map(renderTable)}
    </View>
  );
}
