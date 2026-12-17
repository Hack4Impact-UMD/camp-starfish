import { Anchor } from "@mantine/core";
import Link from "next/link";
import { UNSAVED_CHANGES_GUARD_ATTRIBUTE } from "@/hooks/useUnsavedChangesWarning";

const AnchorThemeExtension = Anchor.extend({
  classNames: {
    root: 'text-neutral-8 hover:text-neutral-9 cursor-pointer'
  },
  defaultProps: {
    component: Link,
    underline: 'hover',
    // In-app links ask for confirmation before leaving a page with unsaved changes (see useUnsavedChangesWarning)
    [UNSAVED_CHANGES_GUARD_ATTRIBUTE]: true,
  }
});

export default AnchorThemeExtension;
