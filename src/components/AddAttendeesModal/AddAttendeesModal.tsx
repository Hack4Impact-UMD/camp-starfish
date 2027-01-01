import { Alert, Stepper } from "@mantine/core";
import { modals } from "@mantine/modals";
import SelectAttendeesScreen from "./SelectAttendeesScreen";
import InputCamperDataScreen from "./InputCamperDataScreen";
import InputStaffDataScreen from "./InputStaffDataScreen";
import AddAttendeesModalStoreProvider, {
  useActiveStep,
} from "./AddAttendeesModalStore";
import { Suspense } from "react";
import LoadingPage from "@/app/loading";
import { ErrorBoundary } from "react-error-boundary";
import ErrorPage from "@/app/error";
import ConfirmationScreen from "./ConfirmationScreen";
import useBunkList from "@/hooks/bunks/useBunkList";

interface AddAttendeesModalProps {
  sessionId: string;
}

export function AddAttendeesModal(props: AddAttendeesModalProps) {
  const { sessionId } = props;
  const activeStep = useActiveStep();
  const { data: bunks } = useBunkList(sessionId);
  return (
    <ErrorBoundary
      fallbackRender={({ error }) => (
        <ErrorPage
          error={error instanceof Error ? error : Error("Unknown Error")}
        />
      )}
    >
      {bunks?.length === 0 && (
        <Alert color="warning" title="This session has no bunks" mb="md">
          Campers and staff need a bunk. Close this window and add one with
          &quot;Add Bunk&quot; first. Admins can be added without one.
        </Alert>
      )}
      <Suspense fallback={<LoadingPage />}>
        <Stepper active={activeStep} allowNextStepsSelect={false}>
          <Stepper.Step label="Select Attendees">
            <SelectAttendeesScreen sessionId={sessionId} />
          </Stepper.Step>
          <Stepper.Step label="Input Camper Data">
            <InputCamperDataScreen sessionId={sessionId} />
          </Stepper.Step>
          <Stepper.Step label="Input Staff Data">
            <InputStaffDataScreen sessionId={sessionId} />
          </Stepper.Step>
          <Stepper.Completed>
            <ConfirmationScreen sessionId={sessionId} />
          </Stepper.Completed>
        </Stepper>
      </Suspense>
    </ErrorBoundary>
  );
}

export default function openAddAttendeesModal(sessionId: string) {
  modals.open({
    title: "Add Attendees",
    children: (
      <AddAttendeesModalStoreProvider>
        <AddAttendeesModal sessionId={sessionId} />
      </AddAttendeesModalStoreProvider>
    ),
    classNames: {
      body: 'p-sm'
    },
    size: "xl",
  });
}
