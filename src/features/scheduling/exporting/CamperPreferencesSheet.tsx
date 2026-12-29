import React from "react";
import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import { AGE_GROUPS, AgeGroup } from "@/types/sessions/sessionTypes";
import { SectionSchedule } from "@/types/scheduling/schedulingTypes";
import {
  isBundleActivity,
  isBundleSectionSchedule,
  isBunkJamboreeSectionSchedule,
} from "@/types/scheduling/schedulingTypeGuards";
import {
  getActivityName,
  getBlockIndexFromNum,
  getBlocksInOrder,
} from "@/types/scheduling/schedulingUtils";

const styles = StyleSheet.create({
  page: { padding: 40, fontSize: 12, fontFamily: "Helvetica" },
  title: {
    fontSize: 18,
    textAlign: "center",
    marginBottom: 16,
    fontWeight: "bold",
  },
  nameRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  block: { marginTop: 12 },
  blockTitle: { fontSize: 14, fontWeight: "bold", marginBottom: 4 },
  activity: {
    marginLeft: 10,
    marginBottom: 6,
    display: "flex",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  activityInfo: { flex: 1, paddingRight: 10 },
  activityName: { fontWeight: "bold" },
  activityDesc: { fontSize: 11 },
});

type CamperPreferencesSheetProps = {
  schedule: SectionSchedule;
  sectionName: string;
};

/** A blank form to print and hand out. Bundle sections get one form per age group, since each has its own activities. */
export function CamperPreferencesSheet(props: CamperPreferencesSheetProps) {
  const { schedule } = props;
  return (
    <Document>
      {isBundleSectionSchedule(schedule) ? (
        AGE_GROUPS.map((ageGroup) => (
          <CamperPreferencesPage key={ageGroup} {...props} ageGroup={ageGroup} />
        ))
      ) : (
        <CamperPreferencesPage {...props} />
      )}
    </Document>
  );
}

function CamperPreferencesPage(
  props: CamperPreferencesSheetProps & { ageGroup?: AgeGroup },
) {
  const { schedule, sectionName, ageGroup } = props;
  return (
    <Page size="A4" style={styles.page}>
      <View style={styles.nameRow}>
        {/* Bunks fill in one form together for bunk jamborees */}
        {!isBunkJamboreeSectionSchedule(schedule) && (
          <Text>Name: ____________________________</Text>
        )}
        <Text>Bunk: ___________</Text>
      </View>

      <Text style={styles.title}>
        {`${sectionName} Preference Sheet${ageGroup ? ` - ${ageGroup}` : ""}`}
      </Text>
      <Text>Number the activities in each block. 1 is your first choice.</Text>

      {getBlocksInOrder(schedule.blocks).map(([blockId, block], i) => {
        const activities = Object.values(block.activities).filter(
          (activity) =>
            !ageGroup ||
            !isBundleActivity(activity) ||
            activity.ageGroup === ageGroup,
        );
        if (activities.length === 0) return null;
        return (
          <View key={blockId} style={styles.block}>
            <Text style={styles.blockTitle}>Block {getBlockIndexFromNum(i)}</Text>
            {activities.map((activity, idx) => (
              <View key={idx} style={styles.activity} wrap={false}>
                <View style={styles.activityInfo}>
                  <Text style={styles.activityName}>
                    {getActivityName(activity)}
                  </Text>
                  {activity.description && (
                    <Text style={styles.activityDesc}>
                      {activity.description}
                    </Text>
                  )}
                </View>
                <Text>__________</Text>
              </View>
            ))}
          </View>
        );
      })}
    </Page>
  );
}
