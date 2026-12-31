import {
  isParsedCounselorCsvData,
  isParsedCamperCsvData,
  ParsedPeopleCsvData,
  PeopleCsvType,
  peopleCsvTypes,
} from "@/features/personManagement/types";
import useParseCamperCsv from "@/features/personManagement/useParseCamperCsv";
import useParseCounselorCsv from "@/features/personManagement/useParseCounselorCsv";
import useProcessCounselorCsv from "@/features/personManagement/useProcessCounselorCsv";
import useProcessCamperCsv from "@/features/personManagement/useProcessCamperCsv";
import { MBToBytes } from "@/utils/fileUtils";
import { Alert, Button, Loader, Radio, ScrollArea, Select, Text, Title } from "@mantine/core";
import { Dropzone, DropzoneProps } from "@mantine/dropzone";
import { modals } from "@mantine/modals";
import { useMemo, useState } from "react";
import { MdOutlineFileUpload } from "react-icons/md";
import { CounselorRole, Gender } from "@/types/people/personTypes";
import { GENDERS, getFullName } from "@/types/people/personUtils";
import usePersonList from "@/hooks/people/usePersonList";
import { ProcessPeopleCsvResponse } from "@/hooks/people/types";
import useNotifications from "@/features/notifications/useNotifications";
import { objectEntriesWithNumberKeys } from "@/utils/stringUtils";
import CounselorPeopleInputTable from "./CounselorPeopleInputTable";
import { Moment } from "moment";
import CamperPeopleInputTable from "./CamperPeopleInputTable";

const peopleCsvTypeToLabel: Record<PeopleCsvType, string> = {
  CAMPER: "Campers",
  COUNSELOR: "Counselors (Admins + Staff)",
};

const MAX_NAMES_IN_NOTIFICATION = 5;

function getPeople(data: ParsedPeopleCsvData) {
  return isParsedCamperCsvData(data) ? data.campers : data;
}

export function UploadPeopleCsvModal() {
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvType, setCsvType] = useState<PeopleCsvType>("CAMPER");
  const [roleSelects, setRoleSelects] = useState<{
    [counselorId: number]: CounselorRole | null;
  } | null>(null);
  const [genderSelects, setGenderSelects] = useState<{
    [counselorId: number]: Gender | null;
  }>({});
  const [dateOfBirthSelects, setDateOfBirthSelects] = useState<{
    [counselorId: number]: Moment | null;
  }>({});

  const parseCamperCsvMutation = useParseCamperCsv();
  const parseCounselorCsvMutation = useParseCounselorCsv();
  const csvData: ParsedPeopleCsvData | undefined =
    csvType === "CAMPER"
      ? parseCamperCsvMutation.data
      : parseCounselorCsvMutation.data;

  // People who already exist are skipped by the upload anyway, so there's no need to fill in their missing fields
  const { data: existingPeople } = usePersonList();
  const { success } = useNotifications();
  const { parsedData, skippedPeople } = useMemo(() => {
    const existingIds = new Set(existingPeople?.map((person) => person.id));
    const isNew = ({ id }: { id: number }) => !existingIds.has(id);
    if (!csvData) return { parsedData: undefined, skippedPeople: [] };
    const parsedData: ParsedPeopleCsvData = isParsedCamperCsvData(csvData)
      ? { campers: csvData.campers.filter(isNew) }
      : csvData.filter(isNew);
    return {
      parsedData,
      skippedPeople: getPeople(csvData).filter((person) => !isNew(person)),
    };
  }, [csvData, existingPeople]);
  const newPeople = parsedData ? getPeople(parsedData) : [];

  const processCamperCsvMutation = useProcessCamperCsv();
  const processCounselorCsvMutation = useProcessCounselorCsv();

  const parseCsvFile = (peopleCsvType: PeopleCsvType, csvFile: File) => {
    processCamperCsvMutation.reset();
    processCounselorCsvMutation.reset();
    if (peopleCsvType === "CAMPER") {
      parseCounselorCsvMutation.reset();
      parseCamperCsvMutation.mutate(
        { csvFile },
        {
          onSuccess: (data) => {
            const genderSelects: { [counselorId: number]: Gender | null } = {};
            const dateOfBirthSelects: { [counselorId: number]: Moment | null } =
              {};
            data.campers.forEach((camper) => {
              genderSelects[camper.id] = null;
              dateOfBirthSelects[camper.id] = null;
            });
            setGenderSelects(genderSelects);
            setDateOfBirthSelects(dateOfBirthSelects);
            setRoleSelects(null);
          },
        },
      );
    } else {
      parseCamperCsvMutation.reset();
      parseCounselorCsvMutation.mutate(
        { csvFile },
        {
          onSuccess: (data) => {
            const roleSelects: { [counselorId: number]: CounselorRole | null } =
              {};
            const genderSelects: { [counselorId: number]: Gender | null } = {};
            const dateOfBirthSelects: { [counselorId: number]: Moment | null } =
              {};
            data.forEach((counselor) => {
              roleSelects[counselor.id] = null;
              genderSelects[counselor.id] = null;
              dateOfBirthSelects[counselor.id] = null;
            });
            setRoleSelects(roleSelects);
            setGenderSelects(genderSelects);
            setDateOfBirthSelects(dateOfBirthSelects);
          },
        },
      );
    }
  };

  const handlePeopleCsvTypeChange = (type: PeopleCsvType) => {
    setCsvType(type);
    if (csvFile) {
      parseCsvFile(type, csvFile);
    }
  };

  const handleFileSelect: DropzoneProps["onDrop"] = (files) => {
    const csvFile = files[0];
    setCsvFile(csvFile);
    parseCsvFile(csvType, csvFile);
  };

  const areAllFieldsFilled = () => {
    if (!parsedData) {
      return true;
    } else if (csvType === "CAMPER" && isParsedCamperCsvData(parsedData)) {
      for (const camper of parsedData.campers) {
        if (!genderSelects[camper.id] || !dateOfBirthSelects[camper.id]) {
          return false;
        }
      }
      return true;
    } else if (
      csvType === "COUNSELOR" &&
      isParsedCounselorCsvData(parsedData) &&
      roleSelects
    ) {
      for (const counselor of parsedData) {
        if (
          !roleSelects[counselor.id] ||
          !genderSelects[counselor.id] ||
          !dateOfBirthSelects[counselor.id]
        ) {
          return false;
        }
      }
      return true;
    }
  };

  const fillEmptyGenders = (gender: Gender | null) =>
    setGenderSelects((prev) =>
      Object.fromEntries(
        objectEntriesWithNumberKeys(prev).map(([id, current]) => [
          id,
          current ?? gender,
        ]),
      ),
    );

  const handleUploaded = ({ skippedIds }: ProcessPeopleCsvResponse) => {
    modals.closeAll();
    const numCreated =
      new Set(newPeople.map((person) => person.id)).size - skippedIds.length;
    // People created by someone else since the list of people loaded go first, since they weren't shown before uploading
    const skippedNames = [
      ...newPeople.filter((person) => skippedIds.includes(person.id)),
      ...skippedPeople,
    ].map((person) => getFullName(person.name));
    const numUnlisted = skippedNames.length - MAX_NAMES_IN_NOTIFICATION;
    success(
      `${numCreated} ${numCreated === 1 ? "person" : "people"} created.` +
        (skippedNames.length > 0
          ? ` Skipped because they already exist: ${skippedNames.slice(0, MAX_NAMES_IN_NOTIFICATION).join(", ")}${numUnlisted > 0 ? ` and ${numUnlisted} more` : ""}.`
          : ""),
    );
  };

  const handleSubmit = () => {
    if (!parsedData) {
      return;
    } else if (
      csvType === "CAMPER" &&
      isParsedCamperCsvData(parsedData) &&
      !roleSelects
    ) {
      processCamperCsvMutation.mutate(
        {
          // @ts-expect-error - Submit button is disabled if any field is missing
          campers: parsedData.campers.map((camper) => ({
            ...camper,
            gender: genderSelects[camper.id],
            dateOfBirth: dateOfBirthSelects[camper.id],
          })),
        },
        { onSuccess: handleUploaded },
      );
      processCounselorCsvMutation.reset();
    } else if (
      csvType === "COUNSELOR" &&
      isParsedCounselorCsvData(parsedData) &&
      roleSelects
    ) {
      processCounselorCsvMutation.mutate(
        {
          // @ts-expect-error - Submit button is disabled if any field is missing
          counselors: parsedData.map((counselor) => ({
            ...counselor,
            role: roleSelects[counselor.id],
            gender: genderSelects[counselor.id],
            dateOfBirth: dateOfBirthSelects[counselor.id],
          })),
        },
        { onSuccess: handleUploaded },
      );
      processCamperCsvMutation.reset();
    }
  };

  return (
    <div className="flex flex-col gap-md items-center">
      <Radio.Group
        classNames={{ root: "w-full" }}
        value={csvType}
        label={"Type of People"}
      >
        <div className="flex flex-col gap-xs">
          {peopleCsvTypes.map((type) => (
            <Radio
              key={type}
              value={type}
              label={peopleCsvTypeToLabel[type]}
              onChange={() => handlePeopleCsvTypeChange(type)}
              required
            />
          ))}
        </div>
      </Radio.Group>
      <Dropzone
        onDrop={handleFileSelect}
        maxFiles={1}
        // Windows often reports CSV files exported from Excel as application/vnd.ms-excel
        accept={{ "text/csv": [".csv"], "application/vnd.ms-excel": [".csv"] }}
        maxSize={MBToBytes(5)}
      >
        <MdOutlineFileUpload size={60} />
        <Text>
          {csvFile
            ? `Selected File: "${csvFile.name}"`
            : "Upload a people CSV file exported from Campminder here (Max: 5MB)"}
        </Text>
      </Dropzone>
      {(parseCamperCsvMutation.isPending ||
        parseCounselorCsvMutation.isPending) && (
        <Loader className="self-center" size="xs" />
      )}
      {parseCamperCsvMutation.error && (
        <Text className="text-error text-sm text-center">
          {parseCamperCsvMutation.error.message}
        </Text>
      )}
      {parseCounselorCsvMutation.error && (
        <Text className="text-error text-sm text-center">
          {parseCounselorCsvMutation.error.message}
        </Text>
      )}
      {skippedPeople.length > 0 && (
        <Alert
          color="warning"
          className="w-full max-w-2xl"
          title={
            newPeople.length === 0
              ? "Everyone in this file already exists"
              : `Already exist and will be skipped (${skippedPeople.length})`
          }
        >
          <ScrollArea.Autosize className="max-h-[15vh]">
            {skippedPeople
              .map((person) => `${getFullName(person.name)} (${person.id})`)
              .join(", ")}
          </ScrollArea.Autosize>
        </Alert>
      )}
      {parsedData && newPeople.length > 0 && (
        <>
          <Title order={6}>
            The following people were found. Please provide the missing fields
            before uploading.
          </Title>
          <Select
            className="self-start"
            label="Set all empty genders to"
            data={GENDERS}
            value={null}
            onChange={fillEmptyGenders}
          />
          <ScrollArea.Autosize className="max-h-[40vh] w-full">
            {isParsedCamperCsvData(parsedData) ? (
              <CamperPeopleInputTable
                campers={parsedData}
                genderSelects={genderSelects}
                setGenderSelects={setGenderSelects}
                dateOfBirthSelects={dateOfBirthSelects}
                setDateOfBirthSelects={setDateOfBirthSelects}
              />
            ) : (
              <CounselorPeopleInputTable
                counselors={parsedData}
                roleSelects={roleSelects!}
                setRoleSelects={setRoleSelects}
                genderSelects={genderSelects}
                setGenderSelects={setGenderSelects}
                dateOfBirthSelects={dateOfBirthSelects}
                setDateOfBirthSelects={setDateOfBirthSelects}
              />
            )}
          </ScrollArea.Autosize>
        </>
      )}
      <Button
        classNames={{ root: "self-center" }}
        onClick={handleSubmit}
        disabled={newPeople.length === 0 || !areAllFieldsFilled()}
        loading={
          processCamperCsvMutation.isPending ||
          processCounselorCsvMutation.isPending
        }
      >
        Create People
      </Button>
      {processCamperCsvMutation.error && (
        <Text className="text-error text-sm text-center">
          {processCamperCsvMutation.error.message}
        </Text>
      )}
      {processCounselorCsvMutation.error && (
        <Text className="text-error text-sm text-center">
          {processCounselorCsvMutation.error.message}
        </Text>
      )}
    </div>
  );
}

export default function openUploadPeopleCsvModal() {
  modals.open({
    title: "Upload People CSV",
    children: <UploadPeopleCsvModal />,
    size: "auto",
  });
}
