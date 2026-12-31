import React from "react";
import { View, Text, StyleSheet } from "@react-pdf/renderer";
import {
  StaffAttendee,
  CamperAttendee,
  AdminAttendee,
  Bunk,
} from "@/types/sessions/sessionTypes";
import { SectionSchedule } from "@/types/scheduling/schedulingTypes";
import {
  getAttendeeName,
  getAttendeesById,
  groupAttendeesByBunk,
} from "@/features/scheduling/generation/schedulingUtils";
import {
  isBundleActivity,
  isIndividualActivityAssignments,
} from "@/types/scheduling/schedulingTypeGuards";
import { getFullName } from "@/types/people/personUtils";
import { getBlockIndexFromNum, getBlocksInOrder } from "@/types/scheduling/schedulingUtils";
import { objectKeys, objectValues } from "@/utils/types/typeUtils";
import { toRecord } from "@/utils/data/toRecord";

interface BlockRatiosGridProps {
  schedule: SectionSchedule;
  campers: CamperAttendee[];
  staff: StaffAttendee[];
  admins: AdminAttendee[];
  bunks: Bunk[];
}

const styles = StyleSheet.create({
  // Container styles
  container: {
    flexDirection: "column",
    border: "1pt solid black",
    margin: 10,
  },
  row: {
    flexDirection: "row",
    minHeight: 20,
  },

  // Block header styles
  blockHeader: {
    flex: 1,
    border: "1pt solid black",
    backgroundColor: "#f0f0f0",
    padding: 5,
    textAlign: "center",
    fontWeight: "bold",
    fontSize: 8,
  },

  // Activity header styles
  activityHeader: {
    flex: 1,
    borderTop: "1pt solid black",
    borderLeft: "1pt solid black",
    borderRight: "1pt solid black",
    borderBottom: "0.25pt solid black", // Lighter border underneath activity header
    padding: 5,
    textAlign: "center",
    fontSize: 6,
  },

  // Campers cell (left column) - lighter right border, strong left border
  campersCell: {
    flex: 1,
    borderTop: "1pt solid black",
    borderLeft: "1pt solid black",
    borderBottom: "1pt solid black",
    borderRight: "0.25pt solid black",
    padding: 3,
    fontSize: 6,
    textAlign: "center",
  },

  // Staff cell (right column) - strong right border, lighter left border
  staffCell: {
    flex: 1,
    borderTop: "1pt solid black",
    borderLeft: "0.25pt solid black",
    borderBottom: "1pt solid black",
    borderRight: "1pt solid black",
    padding: 3,
    fontSize: 6,
    textAlign: "center",
  },
});

export default function BlockRatiosGrid({
  schedule,
  campers,
  staff,
  admins,
  bunks
}: BlockRatiosGridProps) {
  const blocks = getBlocksInOrder(schedule.blocks)

  const attendeesById = getAttendeesById([...campers, ...staff, ...admins]);
  const campersByBunk = groupAttendeesByBunk(campers);
  const staffByBunk = groupAttendeesByBunk(staff);
  const bunksById = toRecord(bunks, (bunk) => bunk.bunkId);

  // Find the maximum number of activities across all blocks
  const maxActivities = Math.max(
    ...blocks.map(([_blockId, block]) => objectKeys(block.activities).length),
  );

  return (
    <View style={styles.container}>
      {/* Block Headers Row */}
      <View style={styles.row}>
        {blocks.map(([blockId, _block], i) => (
          <View key={blockId} style={styles.blockHeader}>
            <Text>BLOCK {getBlockIndexFromNum(i)}</Text>
          </View>
        ))}
      </View>

      {/* Render activities row by row across all blocks */}
      {Array.from({ length: maxActivities }).map((_, activityIndex) => {
        const isGrayRow = activityIndex % 2 === 0; // Start with gray (index 0), then white (index 1), etc.
        const rowBgColor = isGrayRow ? "#d9d9d9" : "#ffffff";

        return (
          <React.Fragment key={`activity-row-${activityIndex}`}>
            {/* Activity Headers Row */}
            <View style={styles.row}>
              {blocks.map(([blockId, block]) => {
                const sortedActivities = objectValues(block.activities).sort((activityA, activityB) => activityA.name.localeCompare(activityB.name))
                const activity = sortedActivities[activityIndex];
                if (!activity)
                  return (
                    <View
                      key={`header-${blockId}-${activityIndex}`}
                      style={[
                        styles.activityHeader,
                        { backgroundColor: rowBgColor },
                      ]}
                    />
                  );
                const headerText = activity
                  ? isBundleActivity(activity)
                    ? `${activity.programAreaId}: ${activity.name}`
                    : activity.name
                  : "";
                return (
                  <View
                    key={`header-${blockId}-${activityIndex}`}
                    style={[
                      styles.activityHeader,
                      { backgroundColor: rowBgColor },
                    ]}
                  >
                    <Text>{headerText}</Text>
                  </View>
                );
              })}
            </View>

            {/* Data Columns Row - all aligned to same height */}
            <View style={styles.row}>
              {blocks.map(([blockId, block]) => {
                const sortedActivities = objectValues(block.activities).sort((activityA, activityB) => activityA.name.localeCompare(activityB.name))
                const activity = sortedActivities[activityIndex];
                if (!activity)
                  return (
                    <View
                      key={`data-${blockId}-${activityIndex}`}
                      style={{ flex: 1, flexDirection: "row" }}
                    />
                  );

                const counselorIds = isIndividualActivityAssignments(activity)
                  ? [
                      ...activity.staffIds,
                      ...activity.adminIds,
                    ]
                  : [
                      ...activity.bunkIds.flatMap((bunkId) =>
                        (staffByBunk[bunkId] ?? []).map(
                          (counselor) => counselor.attendeeId,
                        ),
                      ),
                      ...activity.adminIds,
                    ];

                return (
                  <View
                    key={`data-${blockId}-${activityIndex}`}
                    style={{ flex: 1, flexDirection: "row" }}
                  >
                    <View
                      style={[
                        styles.campersCell,
                        { backgroundColor: rowBgColor },
                      ]}
                    >
                      {isIndividualActivityAssignments(activity)
                        ? activity.camperIds.map((camperId) => (
                            <Text key={camperId}>
                              {getAttendeeName(attendeesById, camperId)}
                            </Text>
                          ))
                        : activity.bunkIds.map((bunkId) => (
                            <View key={bunkId}>
                              <Text style={{ fontWeight: "bold" }}>
                                Bunk {bunksById[bunkId].bunkNum}
                              </Text>
                              {(campersByBunk[bunkId] ?? []).map((camper) => (
                                <Text key={camper.attendeeId}>
                                  {getFullName(camper.snapshot.name)}
                                </Text>
                              ))}
                            </View>
                          ))}
                    </View>
                    <View
                      style={[
                        styles.staffCell,
                        { backgroundColor: rowBgColor },
                      ]}
                    >
                      {counselorIds.map((counselorId) => (
                        <Text
                          key={counselorId}
                          style={
                            attendeesById[counselorId]?.role === "ADMIN"
                              ? { fontWeight: "bold" }
                              : {}
                          }
                        >
                          {getAttendeeName(attendeesById, counselorId)}
                        </Text>
                      ))}
                    </View>
                  </View>
                );
              })}
            </View>
          </React.Fragment>
        );
      })}
    </View>
  );
}
