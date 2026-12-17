import darkBgLogo from "../assets/logos/darkBgLogo.png";
import h4ILogo from "../assets/icons/h4ILogo.png";
import { Anchor, Image, Text } from "@mantine/core";
import {
  FaFacebook,
  FaInstagram,
  FaLinkedin,
  FaYoutube,
} from "react-icons/fa6";
import { ActionIcon } from "@mantine/core";

export default function Footer() {
  return (
    <div className="w-full h-70 bg-blue-8">
      <div className="flex pb-8.5 justify-around items-end h-full flex-wrap font-lato">
        <div className="flex flex-col w-52 gap-6">
          <Image
            src={darkBgLogo.src}
            alt="Logo"
            width={222}
            height={214.37}
          />
          <div className="flex flex-row gap-3">
            <Anchor href="https://www.facebook.com/campstarfish/">
              <ActionIcon color="orange" size="md">
                <FaFacebook />
              </ActionIcon>
            </Anchor>
            <Anchor href="https://www.instagram.com/campstarfishrindge">
              <ActionIcon color="orange" size="md">
                <FaInstagram />
              </ActionIcon>
            </Anchor>
            <Anchor href="https://www.linkedin.com/company/camp-starfish/">
              <ActionIcon color="orange" size="md">
                <FaLinkedin />
              </ActionIcon>
            </Anchor>
            <Anchor href="https://www.youtube.com/@CampStarfish">
              <ActionIcon color="orange" size="md">
                <FaYoutube />
              </ActionIcon>
            </Anchor>
          </div>
        </div>
        <div className="flex flex-col w-52">
          <Text className="mb-6 font-bold text-white">Year-Round Office</Text>
          <Text className="mb-6 text-white">
            873 Main St. Suite 1<br></br>Ashby, MA 01431
          </Text>
          <Text className="text-white">
            <span className="font-bold">Phone: </span>978-637-2617
          </Text>
          <Text className="text-white">
            <span className="font-bold">Fax: </span>978-849-5004
          </Text>
          <Text className="text-white">
            <span className="font-bold">Email: </span>
            <Anchor
              href="mailto:info@campstarfish.org"
              underline="hover"
            >
              info@campstarfish.org
            </Anchor>
          </Text>
        </div>
        <div className="flex flex-col w-52">
          <Text className="mb-6 font-bold text-white">Summer Office</Text>
          <Text className="mb-6 text-white">
            12 Camp Monomonac Rd.,<br></br>Rindge, NH 03461
          </Text>
          <Text className="text-white">
            <span className="font-bold">Phone: </span>603-899-9590
          </Text>
          <Text className="text-white">
            <span className="font-bold">Fax: </span>978-849-5004
          </Text>
          <Text className="text-white">
            <span className="font-bold ">Email: </span>
            <Anchor
              href={`mailto:${"info@campstarfish.org"}`}
              underline="hover"
            >
              info@campstarfish.org
            </Anchor>
          </Text>
        </div>
        <Anchor
          href="https://umd.hack4impact.org/ourwork/camp-starfish"
          target="_blank"
          underline="always"
        >
          <div className="flex flex-col justify-center items-end gap-xs">
            <Text className="text-right">
              Built By<br/>Hack4Impact-UMD
            </Text>
            <Image
              src={h4ILogo.src}
              alt="Hack4Impact-UMD Logo"
              width={40}
              height={40}
              className="w-10 h-10"
            />
          </div>
        </Anchor>
      </div>
    </div>
  );
}
