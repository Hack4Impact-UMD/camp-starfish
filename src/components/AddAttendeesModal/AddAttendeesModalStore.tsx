import {
  AGE_GROUPS,
  AgeGroup,
  AttendeeRole,
  CamperAttendee,
  StaffAttendee,
} from "@/types/sessions/sessionTypes";
import { objectEntriesWithNumberKeys } from "@/utils/stringUtils";
import { createStore, StoreApi, useStore } from "zustand";
import { z } from "zod";
import { createContext, useContext, useState } from "react";
import { UUIDV4, UUIDV4Schema } from "@/types/utils/idTypes";
import { Nullable } from "@/utils/types/typeUtils";

const enum AddAttendeesModalScreens {
  SELECT_ATTENDEES,
  INPUT_CAMPER_DATA,
  INPUT_STAFF_DATA,
  CONFIRMATION,
}

interface AddAttendeesModalStoreState {
  activeStep: AddAttendeesModalScreens;
  selectedAttendeeIds: number[];
  additionalCamperData: Record<
    number,
    Nullable<Pick<CamperAttendee, "ageGroup" | "bunkId">>
  >;
  additionalStaffData: Record<
    number,
    Nullable<Pick<StaffAttendee, "bunkId">> &
      Pick<StaffAttendee, "isLeadBunkCounselor">
  >;
}

export const AdditionalCamperDataSchema = z.record(
  z.coerce.number().min(1),
  z.object({
    ageGroup: z.enum(AGE_GROUPS),
    bunkId: UUIDV4Schema.nullable(),
  }),
);

export const AdditionalStaffDataSchema = z.record(
  z.coerce.number().min(1),
  z.object({
    bunkId: UUIDV4Schema,
    isLeadBunkCounselor: z.boolean(),
  }),
);

interface AddAttendeesModalStoreActions {
  prevStep: () => void;
  nextStep: () => void;
  selectAttendeeId: (attendeeId: number, role: AttendeeRole) => void;
  deselectAttendeeId: (attendeeId: number, role: AttendeeRole) => void;
  setBunkId: (attendeeId: number, bunkId: UUIDV4 | null) => void;
  setAgeGroup: (attendeeId: number, ageGroup: AgeGroup | null) => void;
  setIsLeadBunkCounselor: (
    attendeeId: number,
    isLeadBunkCounselor: boolean,
  ) => void;
}

type AddAttendeesModalStore = AddAttendeesModalStoreState & {
  actions: AddAttendeesModalStoreActions;
};

const AddAttendeesModalStoreContext =
  createContext<StoreApi<AddAttendeesModalStore> | null>(null);

export default function AddAttendeesModalStoreProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [store] = useState(() =>
    createStore<AddAttendeesModalStore>((set) => ({
      activeStep: AddAttendeesModalScreens.SELECT_ATTENDEES,
      selectedAttendeeIds: [],
      additionalCamperData: {},
      additionalStaffData: {},
      actions: {
        prevStep: () =>
          set((state) =>
            state.activeStep === AddAttendeesModalScreens.SELECT_ATTENDEES
              ? {}
              : { activeStep: state.activeStep - 1 },
          ),
        nextStep: () =>
          set((state) =>
            state.activeStep === AddAttendeesModalScreens.CONFIRMATION
              ? {}
              : { activeStep: state.activeStep + 1 },
          ),
        selectAttendeeId: (attendeeId, role) => {
          switch (role) {
            case "CAMPER":
              return set((state) => ({
                selectedAttendeeIds: [...state.selectedAttendeeIds, attendeeId],
                additionalCamperData: {
                  ...state.additionalCamperData,
                  [attendeeId]: {
                    ageGroup: null,
                    bunkId: null
                  },
                },
              }));
            case "STAFF":
              return set((state) => ({
                selectedAttendeeIds: [...state.selectedAttendeeIds, attendeeId],
                additionalStaffData: {
                  ...state.additionalStaffData,
                  [attendeeId]: {
                    isLeadBunkCounselor: false,
                    bunkId: null
                  },
                },
              }));
            case "ADMIN":
              return set((state) => ({
                selectedAttendeeIds: [...state.selectedAttendeeIds, attendeeId],
              }));
          }
        },
        deselectAttendeeId: (attendeeId, role) => {
          switch (role) {
            case "CAMPER":
              return set((state) => ({
                selectedAttendeeIds: state.selectedAttendeeIds.filter(
                  (a) => a !== attendeeId,
                ),
                additionalCamperData: Object.fromEntries(
                  objectEntriesWithNumberKeys(
                    state.additionalCamperData,
                  ).filter(([camperId, _camper]) => camperId !== attendeeId),
                ),
              }));
            case "STAFF":
              return set((state) => ({
                selectedAttendeeIds: state.selectedAttendeeIds.filter(
                  (a) => a !== attendeeId,
                ),
                additionalStaffData: Object.fromEntries(
                  objectEntriesWithNumberKeys(state.additionalStaffData).filter(
                    ([stafferId, _staffer]) => stafferId !== attendeeId,
                  ),
                ),
              }));
            case "ADMIN":
              return set((state) => ({
                selectedAttendeeIds: state.selectedAttendeeIds.filter(
                  (a) => a !== attendeeId,
                ),
              }));
          }
        },
        setBunkId: (attendeeId, bunkId) =>
          set((state) => {
            if (attendeeId in state.additionalCamperData) {
              return {
                additionalCamperData: {
                  ...state.additionalCamperData,
                  [attendeeId]: {
                    ...state.additionalCamperData[attendeeId],
                    bunkId,
                  },
                },
              };
            } else if (attendeeId in state.additionalStaffData) {
              return {
                additionalStaffData: {
                  ...state.additionalStaffData,
                  [attendeeId]: {
                    ...state.additionalStaffData[attendeeId],
                    bunkId,
                  },
                },
              };
            }
            return {};
          }),
        setAgeGroup: (attendeeId, ageGroup) =>
          set((state) => {
            if (attendeeId in state.additionalCamperData) {
              return {
                additionalCamperData: {
                  ...state.additionalCamperData,
                  [attendeeId]: {
                    ...state.additionalCamperData[attendeeId],
                    ageGroup,
                  },
                },
              };
            }
            return {};
          }),
        setIsLeadBunkCounselor: (attendeeId, isLeadBunkCounselor) =>
          set((state) => {
            if (attendeeId in state.additionalStaffData) {
              return {
                additionalStaffData: {
                  ...state.additionalStaffData,
                  [attendeeId]: {
                    ...state.additionalStaffData[attendeeId],
                    isLeadBunkCounselor,
                  },
                },
              };
            }
            return {};
          }),
      },
    })),
  );

  return (
    <AddAttendeesModalStoreContext.Provider value={store}>
      {children}
    </AddAttendeesModalStoreContext.Provider>
  );
}

function useAddAttendeesModalStore<T>(
  selector: (state: AddAttendeesModalStore) => T,
) {
  const store = useContext(AddAttendeesModalStoreContext);
  if (!store) {
    throw new Error("Missing AddAttendeesModalStoreProvider");
  }
  return useStore(store, selector);
}

export const useActiveStep = () =>
  useAddAttendeesModalStore((state) => state.activeStep);
export const useSelectedAttendeeIds = () =>
  useAddAttendeesModalStore((state) => state.selectedAttendeeIds);
export const useAdditionalCamperData = () =>
  useAddAttendeesModalStore((state) => state.additionalCamperData);
export const useAdditionalStaffData = () =>
  useAddAttendeesModalStore((state) => state.additionalStaffData);
export const useAddAttendeesModalActions = () =>
  useAddAttendeesModalStore((state) => state.actions);
