import { useState } from "react";
import { Alert, Button, Loader, ScrollArea, Text } from "@mantine/core";
import { Dropzone } from "@mantine/dropzone";
import { modals } from "@mantine/modals";
import { useMutation } from "@tanstack/react-query";
import { MdOutlineFileUpload } from "react-icons/md";
import { MBToBytes } from "@/utils/fileUtils";
import { PreferenceEdits, PreferenceGroup } from "@/features/scheduling/preferences/preferenceGroups";
import { parsePreferencesCsv } from "@/features/scheduling/preferences/preferencesCsv";

interface ImportPreferencesModalProps {
  groups: PreferenceGroup[];
  ownerType: "CAMPER" | "BUNK";
  /** Called with the imported ranks once the file has no errors and the user confirms. Nothing is saved before that. */
  onConfirm: (edits: PreferenceEdits) => void;
}

const MODAL_ID = "import-preferences-modal";

function ImportPreferencesModal(props: ImportPreferencesModalProps) {
  const { groups, ownerType, onConfirm } = props;

  const parseMutation = useMutation({
    mutationFn: async (file: File) =>
      parsePreferencesCsv(await file.text(), groups, ownerType),
  });
  const [isFileRejected, setIsFileRejected] = useState(false);
  const result = parseMutation.data;
  const isValid = result !== undefined && result.errors.length === 0;
  const owners = ownerType === "BUNK" ? "bunk(s)" : "camper(s)";

  return (
    <div className="flex flex-col gap-md">
      <Text>
        {`Fill in the CSV template for this section, then upload it here. In each block where a ${ownerType === "BUNK" ? "bunk" : "camper"} has any ranks in the file, they replace all of their current ranks for that block. Blocks left blank aren't changed.`}
      </Text>
      <Dropzone
        // Required, but it also runs for the valid files of a partly rejected drop, so onDropAny is used instead
        onDrop={() => {}}
        onDropAny={(files, rejections) => {
          const isRejected = rejections.length > 0;
          setIsFileRejected(isRejected);
          if (isRejected) {
            // Forget the previous file, so it can't be imported by mistake
            parseMutation.reset();
          } else {
            parseMutation.mutate(files[0]);
          }
        }}
        maxFiles={1}
        // Windows often reports CSV files exported from Excel as application/vnd.ms-excel
        accept={{ "text/csv": [".csv"], "application/vnd.ms-excel": [".csv"] }}
        maxSize={MBToBytes(5)}
      >
        <MdOutlineFileUpload size={60} />
        <Text>
          {parseMutation.variables
            ? `Selected File: "${parseMutation.variables.name}"`
            : "Upload a preferences CSV file here (Max: 5MB)"}
        </Text>
      </Dropzone>
      {isFileRejected && (
        <Text className="text-error text-sm text-center" role="alert">
          That file can&apos;t be used. Upload a single CSV file of up to 5MB.
        </Text>
      )}
      {parseMutation.isPending && <Loader className="self-center" size="xs" />}
      {parseMutation.isError && (
        <Text className="text-error text-sm text-center">
          The file could not be read. Please try again.
        </Text>
      )}
      {result && result.errors.length > 0 && (
        <Alert
          color="red"
          title={`${result.errors.length} problem(s) found. Fix the file and upload it again.`}
        >
          <ScrollArea.Autosize className="max-h-[40vh]">
            <ul className="list-disc pl-5">
              {result.errors.map(({ line, message }, i) => (
                <li key={i}>
                  <strong>Line {line}:</strong> {message}
                </li>
              ))}
            </ul>
          </ScrollArea.Autosize>
        </Alert>
      )}
      {isValid && (
        <Text>
          {`Found ranks for ${result.ownerCount} ${owners}. They'll be added to the table for you to review, and aren't saved until you press Save.`}
        </Text>
      )}
      <Button
        className="self-center"
        color="green"
        disabled={!isValid}
        onClick={() => {
          if (!isValid) return;
          onConfirm(result.edits);
          modals.close(MODAL_ID);
        }}
      >
        Add to table
      </Button>
    </div>
  );
}

export default function openImportPreferencesModal(
  props: ImportPreferencesModalProps,
) {
  modals.open({
    modalId: MODAL_ID,
    title: "Import Preferences CSV",
    children: <ImportPreferencesModal {...props} />,
    size: "lg",
  });
}
