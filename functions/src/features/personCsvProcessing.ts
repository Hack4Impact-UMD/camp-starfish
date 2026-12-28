import { Role } from "@/types/people/personTypes";
import { HttpsError, onCall } from "firebase-functions/https"
import { adminDb } from "../config/firebaseAdminConfig";
import { batchGetPersonDocs, createPersonDoc } from "../data/firestore/people";
import { Timestamp } from "firebase-admin/firestore";
import moment from "moment";
import { z } from "zod";
import { EmailSchema, GenderSchema, NameSchema, ProcessPeopleCsvResponse } from "@/hooks/people/types";

const DateOfBirthSchema = z.string().refine(value => moment(value).isValid(), "Invalid date of birth");

const ProcessCamperCsvRequestSchema = z.object({
  campers: z.array(z.object({
    id: z.number().int().positive(),
    name: NameSchema,
    gender: GenderSchema,
    dateOfBirth: DateOfBirthSchema,
  })),
});

const ProcessCounselorCsvRequestSchema = z.object({
  counselors: z.array(z.object({
    id: z.number().int().positive(),
    name: NameSchema,
    email: EmailSchema,
    role: z.enum(["STAFF", "ADMIN"]),
    gender: GenderSchema,
    dateOfBirth: DateOfBirthSchema,
  })),
});

/** The client sends the request as a JSON string. */
function parseRequest<T extends z.ZodTypeAny>(data: unknown, schema: T): z.infer<T> {
  let json: unknown;
  try {
    json = typeof data === "string" ? JSON.parse(data) : data;
  } catch {
    throw new HttpsError("invalid-argument", "Invalid request");
  }
  const result = schema.safeParse(json);
  if (!result.success) {
    throw new HttpsError("invalid-argument", "Invalid request: " + result.error.message);
  }
  return result.data;
}

/** Keeps the first row for each ID, so a repeated ID in the CSV doesn't make the whole upload fail. */
function uniqueById<T extends { id: number }>(rows: T[]): T[] {
  const seen = new Set<number>();
  return rows.filter(row => !seen.has(row.id) && !!seen.add(row.id));
}

export const processCamperCsv = onCall(async (req): Promise<ProcessPeopleCsvResponse> => {
  const role: Role | undefined = req.auth?.token.role;
  if (!role || role !== "ADMIN") {
    throw new HttpsError("permission-denied", "You do not have permission to create new people.");
  }

  const campers = uniqueById(parseRequest(req.data, ProcessCamperCsvRequestSchema).campers);

  return await adminDb.runTransaction(async (transaction) => {
    const existingPeople = await batchGetPersonDocs(campers.map(camper => camper.id), transaction);
    const newCampers = campers.filter((camper) => existingPeople.every(person => person.id !== camper.id));

    await Promise.all(newCampers.map((camper) => {
      const { id, ...camperDoc } = camper;
      return createPersonDoc(id, {
        ...camperDoc,
        dateOfBirth: Timestamp.fromDate(moment(camperDoc.dateOfBirth).toDate()),
        role: "CAMPER",
        nonoListIds: [],
      }, transaction);
    }));
    return { skippedIds: existingPeople.map(person => person.id) };
  });
});

export const processCounselorCsv = onCall(async (req): Promise<ProcessPeopleCsvResponse> => {
  const role: Role | undefined = req.auth?.token.role;
  if (role !== "ADMIN") {
    throw new HttpsError("permission-denied", "You do not have permission to create new people.");
  }

  const counselors = uniqueById(parseRequest(req.data, ProcessCounselorCsvRequestSchema).counselors);

  return await adminDb.runTransaction(async (transaction) => {
    const existingCounselors = await batchGetPersonDocs(counselors.map(counselor => counselor.id), transaction);
    const newCounselors = counselors.filter(counselor => !existingCounselors.some(person => person.id === counselor.id));
    await Promise.all(newCounselors.map(counselor => {
      const { id, ...counselorDoc } = counselor;
      const dateOfBirth = Timestamp.fromDate(moment(counselorDoc.dateOfBirth).toDate());
      return counselorDoc.role === "STAFF"
        ? createPersonDoc(id, { ...counselorDoc, role: "STAFF", dateOfBirth, nonoListIds: [], yesyesListIds: [] }, transaction)
        : createPersonDoc(id, { ...counselorDoc, role: "ADMIN", dateOfBirth, nonoListIds: [], yesyesListIds: [], isSuperAdmin: false }, transaction);
    }));
    return { skippedIds: existingCounselors.map(person => person.id) };
  })
});
