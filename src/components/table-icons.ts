import type { ComponentType, SVGProps } from "react";

import { BoxIcon } from "@solar-icons/react/linear/box";
import { TagPriceIcon } from "@solar-icons/react/linear/tag-price";
import { CartLarge2Icon } from "@solar-icons/react/linear/cart-large-2";
import { Bag4Icon } from "@solar-icons/react/linear/bag-4";
import { ShopIcon } from "@solar-icons/react/linear/shop";
import { DeliveryIcon } from "@solar-icons/react/linear/delivery";
import { BillListIcon } from "@solar-icons/react/linear/bill-list";
import { WalletIcon } from "@solar-icons/react/linear/wallet";
import { UsersGroupRoundedIcon } from "@solar-icons/react/linear/users-group-rounded";
import { UserIdIcon } from "@solar-icons/react/linear/user-id";
import { PhoneIcon } from "@solar-icons/react/linear/phone";
import { CalendarIcon } from "@solar-icons/react/linear/calendar";
import { DocumentTextIcon } from "@solar-icons/react/linear/document-text";
import { FolderIcon } from "@solar-icons/react/linear/folder";
import { NotebookIcon } from "@solar-icons/react/linear/notebook";
import { Book2Icon } from "@solar-icons/react/linear/book-2";
import { Home2Icon } from "@solar-icons/react/linear/home-2";
import { KeyIcon } from "@solar-icons/react/linear/key";
import { WrenchIcon } from "@solar-icons/react/linear/wrench";
import { LaptopIcon } from "@solar-icons/react/linear/laptop";
import { TShirtIcon } from "@solar-icons/react/linear/t-shirt";
import { SofaIcon } from "@solar-icons/react/linear/sofa";
import { ChefHatIcon } from "@solar-icons/react/linear/chef-hat";
import { CupHotIcon } from "@solar-icons/react/linear/cup-hot";
import { PillIcon } from "@solar-icons/react/linear/pill";
import { LeafIcon } from "@solar-icons/react/linear/leaf";
import { BusIcon } from "@solar-icons/react/linear/bus";
import { GiftIcon } from "@solar-icons/react/linear/gift";
import { StarIcon } from "@solar-icons/react/linear/star";
import { CameraIcon } from "@solar-icons/react/linear/camera";

import type { TableIcon } from "@/core/types";

/** Drawings for the icons a person can pick for a table. */
export const tableIcons: Record<
  TableIcon,
  ComponentType<Omit<SVGProps<SVGSVGElement>, "ref">>
> = {
  box: BoxIcon,
  tag: TagPriceIcon,
  cart: CartLarge2Icon,
  bag: Bag4Icon,
  shop: ShopIcon,
  delivery: DeliveryIcon,
  bill: BillListIcon,
  wallet: WalletIcon,
  users: UsersGroupRoundedIcon,
  user: UserIdIcon,
  phone: PhoneIcon,
  calendar: CalendarIcon,
  document: DocumentTextIcon,
  folder: FolderIcon,
  notebook: NotebookIcon,
  book: Book2Icon,
  home: Home2Icon,
  key: KeyIcon,
  wrench: WrenchIcon,
  laptop: LaptopIcon,
  shirt: TShirtIcon,
  sofa: SofaIcon,
  food: ChefHatIcon,
  cup: CupHotIcon,
  pill: PillIcon,
  leaf: LeafIcon,
  car: BusIcon,
  gift: GiftIcon,
  star: StarIcon,
  camera: CameraIcon,
};
