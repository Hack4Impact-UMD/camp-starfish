export type Collection = RootLevelCollection | SessionsSubcollection | SectionsSubcollection;

export const enum RootLevelCollection {
  PEOPLE = "people",
  PERSON_DIRECTORY = "personDirectory",
  SESSIONS = "sessions",
  PROGRAM_AREAS = "programAreas",
  POSTS = "posts",
  GOOGLE_OAUTH2_TOKENS = "googleOAuth2Tokens",
}

export const enum SessionsSubcollection {
  ATTENDEES = "attendees",
  SECTIONS = "sections",
  BUNKS = "bunks",
  DAYS_OFF_SCHEDULE = "daysOffSchedule",
  NIGHT_SCHEDULES = "nightSchedules",
  FREEPLAYS = "freeplays"
}

export const enum SectionsSubcollection {
  SCHEDULE = "schedule",
  /** Copy of the schedule taken at publish time. STAFF read this one, so edits saved after publishing stay hidden until republished. */
  PUBLISHED_SCHEDULE = "publishedSchedule",
  ACTIVITY_PREFERENCES = "activityPreferences"
}