import { Tabs } from "@mantine/core";

const TabsThemeExtension = Tabs.extend({
  classNames: {
    // Important, since tabs that are links also get the Anchor theme's text colors
    tab: "font-Lato font-bold text-base text-neutral-5! hover:text-blue! hover:bg-blue-0 data-active:text-blue! data-active:bg-blue-0 hover:no-underline! rounded-t-md px-md py-sm",
  },
});

export default TabsThemeExtension;
