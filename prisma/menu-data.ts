import { VegTag } from '@prisma/client';

export interface SeedVariant {
  name: string;
  priceDeltaPaise: number;
}

export interface SeedAddon {
  groupName?: string;
  name: string;
  pricePaise: number;
  maxSelect?: number;
}

export interface SeedMenuItem {
  name: string;
  description?: string;
  priceRupees: number;
  vegTag: VegTag;
  supportsSpiceLevel?: boolean;
  spiceLevels?: string[];
  variants?: SeedVariant[];
  addons?: SeedAddon[];
}

export interface SeedCategory {
  name: string;
  description: string;
  sortOrder: number;
  items: SeedMenuItem[];
}

const ROLL_ADDONS: SeedAddon[] = [
  { groupName: 'Addons', name: 'Extra Egg', pricePaise: 2000, maxSelect: 2 },
  { groupName: 'Addons', name: 'Cheese', pricePaise: 2500, maxSelect: 1 },
];

const NOODLE_ADDONS: SeedAddon[] = [
  { groupName: 'Add On', name: 'Paneer', pricePaise: 3500, maxSelect: 1 },
  { groupName: 'Add On', name: 'Egg', pricePaise: 2000, maxSelect: 1 },
  { groupName: 'Add On', name: 'Mushrooms', pricePaise: 3500, maxSelect: 1 },
  { groupName: 'Add On', name: 'Schezwan', pricePaise: 3000, maxSelect: 1 },
];

const FRIED_RICE_ADDONS: SeedAddon[] = [
  { groupName: 'Add On', name: 'Paneer', pricePaise: 4000, maxSelect: 1 },
  { groupName: 'Add On', name: 'Egg', pricePaise: 4000, maxSelect: 1 },
  { groupName: 'Add On', name: 'Mushroom', pricePaise: 4000, maxSelect: 1 },
  { groupName: 'Add On', name: 'Schezwan', pricePaise: 4000, maxSelect: 1 },
];

const DRY_GRAVY_10 = (): SeedVariant[] => [
  { name: 'Dry', priceDeltaPaise: 0 },
  { name: 'Gravy', priceDeltaPaise: 1000 },
];

const CHOICE_VARIANTS = (names: string[]): SeedVariant[] =>
  names.map((name) => ({ name, priceDeltaPaise: 0 }));

export const RESTAURANT_MENU_CATEGORIES: SeedCategory[] = [
  {
    name: 'Beverages',
    description: 'Water, tea, hot & cold coffee',
    sortOrder: 1,
    items: [
      { name: 'Water', priceRupees: 25, vegTag: VegTag.veg },
      {
        name: 'Tea',
        description: 'Milk / Black / Lemon',
        priceRupees: 25,
        vegTag: VegTag.veg,
        variants: CHOICE_VARIANTS(['Milk', 'Black', 'Lemon']),
      },
      {
        name: 'Coffee',
        description: 'Milk / Black',
        priceRupees: 49,
        vegTag: VegTag.veg,
        variants: CHOICE_VARIANTS(['Milk', 'Black']),
      },
      { name: 'Cold Coffee', priceRupees: 119, vegTag: VegTag.veg },
    ],
  },
  {
    name: 'Mocktails & Drinks',
    description: 'Refreshing mocktails, coolers & lassi',
    sortOrder: 2,
    items: [
      { name: 'Green Mint', priceRupees: 149, vegTag: VegTag.veg },
      { name: 'Passion Fruit', priceRupees: 149, vegTag: VegTag.veg },
      { name: 'Mojito Mint', priceRupees: 149, vegTag: VegTag.veg },
      { name: 'Blue Curacao', priceRupees: 149, vegTag: VegTag.veg },
      { name: 'Black Currant', priceRupees: 149, vegTag: VegTag.veg },
      { name: 'Fresh Lime Soda', priceRupees: 69, vegTag: VegTag.veg },
      { name: 'Masala Cold Drink', priceRupees: 69, vegTag: VegTag.veg },
      {
        name: 'Sweet / Salted Lassi',
        priceRupees: 79,
        vegTag: VegTag.veg,
        variants: CHOICE_VARIANTS(['Sweet', 'Salted']),
      },
    ],
  },
  {
    name: 'Rolls',
    description: 'Freshly wrapped kathi rolls with optional addons',
    sortOrder: 3,
    items: [
      { name: 'Veg Roll', priceRupees: 89, vegTag: VegTag.veg, addons: ROLL_ADDONS },
      { name: 'Egg Roll', priceRupees: 89, vegTag: VegTag.egg, addons: ROLL_ADDONS },
      { name: 'Paneer Roll', priceRupees: 109, vegTag: VegTag.veg, addons: ROLL_ADDONS },
      { name: 'Chicken Roll', priceRupees: 109, vegTag: VegTag.non_veg, addons: ROLL_ADDONS },
    ],
  },
  {
    name: 'Snacks',
    description: 'Crispy pakodas & fries',
    sortOrder: 4,
    items: [
      {
        name: 'Pakoda (Veg / Onion)',
        priceRupees: 169,
        vegTag: VegTag.veg,
        variants: CHOICE_VARIANTS(['Veg', 'Onion']),
      },
      { name: 'Paneer Pakoda (8 Pc)', priceRupees: 189, vegTag: VegTag.veg },
      { name: 'Chicken Pakoda Boneless', priceRupees: 289, vegTag: VegTag.non_veg },
      { name: 'Egg Pakoda', priceRupees: 149, vegTag: VegTag.egg },
      { name: 'French Fries', priceRupees: 149, vegTag: VegTag.veg },
    ],
  },
  {
    name: 'Soups',
    description: 'Hot classic veg & non-veg soups',
    sortOrder: 5,
    items: [
      { name: 'Tomato Soup', priceRupees: 139, vegTag: VegTag.veg },
      { name: 'Hot and Sour Soup (Veg)', priceRupees: 139, vegTag: VegTag.veg },
      { name: 'Hot and Sour Soup (Non-Veg)', priceRupees: 159, vegTag: VegTag.non_veg },
      { name: 'Sweet Corn Soup (Veg)', priceRupees: 139, vegTag: VegTag.veg },
      { name: 'Sweet Corn Soup (Non-Veg)', priceRupees: 159, vegTag: VegTag.non_veg },
      { name: 'Lemon Coriander Soup (Veg)', priceRupees: 139, vegTag: VegTag.veg },
      { name: 'Lemon Coriander Soup (Non-Veg)', priceRupees: 159, vegTag: VegTag.non_veg },
      { name: 'Clear Soup (Veg)', priceRupees: 139, vegTag: VegTag.veg },
      { name: 'Clear Soup (Non-Veg)', priceRupees: 159, vegTag: VegTag.non_veg },
      { name: 'Manchow Soup (Veg)', priceRupees: 139, vegTag: VegTag.veg },
      { name: 'Manchow Soup (Non-Veg)', priceRupees: 159, vegTag: VegTag.non_veg },
      { name: 'Mushroom Clear Soup (Veg)', priceRupees: 139, vegTag: VegTag.veg },
      { name: 'Mushroom Clear Soup (Non-Veg)', priceRupees: 159, vegTag: VegTag.non_veg },
    ],
  },
  {
    name: 'Noodles & Chopsuey',
    description: 'Wok-tossed chowmein & crispy chopsuey',
    sortOrder: 6,
    items: [
      {
        name: 'Veg Chowmein',
        priceRupees: 169,
        vegTag: VegTag.veg,
        supportsSpiceLevel: true,
        addons: NOODLE_ADDONS,
      },
      {
        name: 'Mix Veg Chowmein',
        priceRupees: 199,
        vegTag: VegTag.veg,
        supportsSpiceLevel: true,
        addons: NOODLE_ADDONS,
      },
      {
        name: 'Chicken Chowmein',
        priceRupees: 199,
        vegTag: VegTag.non_veg,
        supportsSpiceLevel: true,
        addons: NOODLE_ADDONS,
      },
      {
        name: 'Non Veg Mix Chowmein',
        priceRupees: 199,
        vegTag: VegTag.non_veg,
        supportsSpiceLevel: true,
        addons: NOODLE_ADDONS,
      },
      { name: 'Veg Chopsuey', priceRupees: 279, vegTag: VegTag.veg },
      { name: 'Chicken Chopsuey', priceRupees: 299, vegTag: VegTag.non_veg },
    ],
  },
  {
    name: 'Chinese Starters (Veg)',
    description: 'Indo-Chinese veg, cheese, paneer & mushroom starters',
    sortOrder: 7,
    items: [
      { name: 'Chana Chilly', priceRupees: 169, vegTag: VegTag.veg, supportsSpiceLevel: true },
      {
        name: 'Veg Chilly (Dry / Gravy)',
        priceRupees: 179,
        vegTag: VegTag.veg,
        supportsSpiceLevel: true,
        variants: DRY_GRAVY_10(),
      },
      {
        name: 'Veg Manchurian (Dry / Gravy)',
        priceRupees: 179,
        vegTag: VegTag.veg,
        supportsSpiceLevel: true,
        variants: DRY_GRAVY_10(),
      },
      { name: 'Honey Chilly Potato', priceRupees: 179, vegTag: VegTag.veg },
      {
        name: 'Baby Corn Chilly Dry / Crispy Baby Corn',
        priceRupees: 229,
        vegTag: VegTag.veg,
        variants: CHOICE_VARIANTS(['Baby Corn Chilly Dry', 'Crispy Baby Corn']),
      },
      { name: 'Corn Salt N Pepper', priceRupees: 249, vegTag: VegTag.veg },
      { name: 'Steamed Corn', priceRupees: 279, vegTag: VegTag.veg },
      { name: 'Soya Chap Chilly', priceRupees: 229, vegTag: VegTag.veg },
      {
        name: 'Cheese Chilly / Cheese Ball',
        priceRupees: 299,
        vegTag: VegTag.veg,
        variants: CHOICE_VARIANTS(['Cheese Chilly', 'Cheese Ball']),
      },
      {
        name: 'Paneer Chilly / Manchurian / 65 (Dry / Gravy)',
        priceRupees: 249,
        vegTag: VegTag.veg,
        supportsSpiceLevel: true,
        variants: [
          { name: 'Chilly Dry', priceDeltaPaise: 0 },
          { name: 'Chilly Gravy', priceDeltaPaise: 1000 },
          { name: 'Manchurian Dry', priceDeltaPaise: 0 },
          { name: 'Manchurian Gravy', priceDeltaPaise: 1000 },
          { name: 'Paneer 65 Dry', priceDeltaPaise: 0 },
          { name: 'Paneer 65 Gravy', priceDeltaPaise: 1000 },
        ],
      },
      { name: 'Paneer Salt N Pepper', priceRupees: 249, vegTag: VegTag.veg },
      { name: 'Paneer Finger (6 Pc)', priceRupees: 289, vegTag: VegTag.veg },
      {
        name: 'Mushroom Chilly / Manchurian / 65 (Dry / Gravy)',
        priceRupees: 229,
        vegTag: VegTag.veg,
        supportsSpiceLevel: true,
        variants: [
          { name: 'Chilly Dry', priceDeltaPaise: 0 },
          { name: 'Chilly Gravy', priceDeltaPaise: 1000 },
          { name: 'Manchurian Dry', priceDeltaPaise: 0 },
          { name: 'Manchurian Gravy', priceDeltaPaise: 1000 },
          { name: 'Mushroom 65 Dry', priceDeltaPaise: 0 },
          { name: 'Mushroom 65 Gravy', priceDeltaPaise: 1000 },
        ],
      },
      { name: 'Mushroom Salt N Pepper', priceRupees: 229, vegTag: VegTag.veg },
    ],
  },
  {
    name: 'Starters (Non-Veg)',
    description: 'Crispy & wok-tossed chicken starters',
    sortOrder: 8,
    items: [
      {
        name: 'Chicken / Pot Kaleji Dry Fry',
        priceRupees: 299,
        vegTag: VegTag.non_veg,
        variants: CHOICE_VARIANTS(['Chicken Dry Fry', 'Pot Kaleji Dry Fry']),
      },
      {
        name: 'Chilly Chicken Bone (Dry / Gravy)',
        priceRupees: 289,
        vegTag: VegTag.non_veg,
        supportsSpiceLevel: true,
        variants: DRY_GRAVY_10(),
      },
      {
        name: 'Chilly Chicken Boneless / Manchurian (Dry / Gravy)',
        priceRupees: 249,
        vegTag: VegTag.non_veg,
        supportsSpiceLevel: true,
        variants: [
          { name: 'Chilly Boneless Dry', priceDeltaPaise: 0 },
          { name: 'Chilly Boneless Gravy', priceDeltaPaise: 1000 },
          { name: 'Chicken Manchurian Dry', priceDeltaPaise: 0 },
          { name: 'Chicken Manchurian Gravy', priceDeltaPaise: 1000 },
        ],
      },
      { name: 'Chicken Lollipop', priceRupees: 249, vegTag: VegTag.non_veg },
      { name: 'Chicken 65', priceRupees: 259, vegTag: VegTag.non_veg, supportsSpiceLevel: true },
      { name: 'Dragon Chicken', priceRupees: 259, vegTag: VegTag.non_veg, supportsSpiceLevel: true },
    ],
  },
  {
    name: 'Tandoor Se (Veg)',
    description: 'Charcoal-grilled veg kebabs & paneer tikka',
    sortOrder: 9,
    items: [
      { name: 'Veg Hara Bhara Kebab', priceRupees: 299, vegTag: VegTag.veg },
      { name: 'Veg Seekh Kebab', priceRupees: 299, vegTag: VegTag.veg },
      { name: 'Grilled Pineapple', priceRupees: 329, vegTag: VegTag.veg },
      {
        name: 'Paneer Tikka (Red / Malai / Haryali)',
        priceRupees: 329,
        vegTag: VegTag.veg,
        supportsSpiceLevel: true,
        variants: CHOICE_VARIANTS(['Red', 'Malai', 'Haryali']),
      },
      { name: 'Paneer Seekh Kebab', priceRupees: 299, vegTag: VegTag.veg },
      {
        name: 'Paneer Lahsuni / Papadi',
        priceRupees: 329,
        vegTag: VegTag.veg,
        variants: CHOICE_VARIANTS(['Paneer Lahsuni', 'Paneer Papadi']),
      },
      {
        name: 'Mushroom Tikka (Red / Malai / Haryali)',
        priceRupees: 329,
        vegTag: VegTag.veg,
        variants: CHOICE_VARIANTS(['Red', 'Malai', 'Haryali']),
      },
      { name: 'Soya Chap Tikka', priceRupees: 239, vegTag: VegTag.veg },
      { name: 'Dahi Ke Sholey', priceRupees: 259, vegTag: VegTag.veg },
    ],
  },
  {
    name: 'Non-Veg Kebabs & Tandoor',
    description: 'Clay-oven chicken kebabs & tandoori chicken',
    sortOrder: 10,
    items: [
      { name: 'Chicken Reshmi Kebab', priceRupees: 319, vegTag: VegTag.non_veg },
      { name: 'Chicken Afghani Kebab', priceRupees: 319, vegTag: VegTag.non_veg },
      { name: 'Chicken Tikka', priceRupees: 319, vegTag: VegTag.non_veg, supportsSpiceLevel: true },
      { name: 'Chicken Malai Tikka', priceRupees: 319, vegTag: VegTag.non_veg },
      { name: 'Chicken Kali Mirch', priceRupees: 319, vegTag: VegTag.non_veg },
      { name: 'Chicken Lehsuni Tikka', priceRupees: 319, vegTag: VegTag.non_veg },
      { name: 'Chicken Seekh Kebab', priceRupees: 299, vegTag: VegTag.non_veg },
      { name: 'Chicken Pahadi Kebab', priceRupees: 319, vegTag: VegTag.non_veg },
      {
        name: 'Tandoori Chicken',
        priceRupees: 299,
        vegTag: VegTag.non_veg,
        supportsSpiceLevel: true,
        variants: [
          { name: 'Half', priceDeltaPaise: 0 },
          { name: 'Full', priceDeltaPaise: 23000 },
        ],
      },
      {
        name: 'White Tandoori Chicken',
        priceRupees: 329,
        vegTag: VegTag.non_veg,
        variants: [
          { name: 'Half', priceDeltaPaise: 0 },
          { name: 'Full', priceDeltaPaise: 30000 },
        ],
      },
    ],
  },
  {
    name: 'Platters',
    description: 'Assorted tandoor platters for sharing',
    sortOrder: 11,
    items: [
      {
        name: 'Veg Platter',
        description:
          'Paneer tikka, Mushroom Tikka, Soya Chap Malai Tikka, Veg Hara Bhara kebab',
        priceRupees: 399,
        vegTag: VegTag.veg,
      },
      {
        name: 'Non-Veg Platter',
        description:
          'Chicken Tikka, Chicken Lehsuni, Chicken Seekh Kebab, Chicken Boti Kebab',
        priceRupees: 459,
        vegTag: VegTag.non_veg,
      },
    ],
  },
  {
    name: 'Condiments & Raita',
    description: 'Salads, papad, raita & curd',
    sortOrder: 12,
    items: [
      { name: 'Green Salad', priceRupees: 99, vegTag: VegTag.veg },
      { name: 'Kachumbar Salad', priceRupees: 129, vegTag: VegTag.veg },
      { name: 'Roasted Papad', priceRupees: 19, vegTag: VegTag.veg },
      { name: 'Fried Papad', priceRupees: 29, vegTag: VegTag.veg },
      { name: 'Masala Papad', priceRupees: 69, vegTag: VegTag.veg },
      { name: 'Peanut Masala', priceRupees: 129, vegTag: VegTag.veg },
      {
        name: 'Raita (Veg / Fruit / Boondi)',
        priceRupees: 79,
        vegTag: VegTag.veg,
        variants: CHOICE_VARIANTS(['Veg Raita', 'Fruit Raita', 'Boondi Raita']),
      },
      {
        name: 'Dahi',
        priceRupees: 39,
        vegTag: VegTag.veg,
        variants: [
          { name: 'Half', priceDeltaPaise: 0 },
          { name: 'Full', priceDeltaPaise: 3000 },
        ],
      },
    ],
  },
  {
    name: 'Parathas',
    description: 'Hot tawa parathas & poori sabji',
    sortOrder: 13,
    items: [
      { name: 'Poori Sabji', priceRupees: 79, vegTag: VegTag.veg },
      { name: 'Plain Paratha', priceRupees: 29, vegTag: VegTag.veg },
      {
        name: 'Stuffed Paratha',
        description: 'Aloo / Gobhi / Sattu / Paneer / Green Peas / Masala',
        priceRupees: 59,
        vegTag: VegTag.veg,
        variants: CHOICE_VARIANTS([
          'Aloo',
          'Gobhi',
          'Sattu',
          'Paneer',
          'Green Peas',
          'Masala',
        ]),
      },
      { name: 'Laccha Paratha', priceRupees: 59, vegTag: VegTag.veg },
    ],
  },
  {
    name: 'Dal',
    description: 'Rich slow-cooked lentils',
    sortOrder: 14,
    items: [
      {
        name: 'Dhaba Dal (Black)',
        priceRupees: 69,
        vegTag: VegTag.veg,
        variants: [
          { name: 'Half', priceDeltaPaise: 0 },
          { name: 'Full', priceDeltaPaise: 6000 },
        ],
      },
      { name: 'Dal Fry (Yellow)', priceRupees: 139, vegTag: VegTag.veg },
      {
        name: 'Butter Dal / Malai Dal',
        priceRupees: 158,
        vegTag: VegTag.veg,
        variants: CHOICE_VARIANTS(['Butter Dal', 'Malai Dal']),
      },
      { name: 'Dal Makhani', priceRupees: 189, vegTag: VegTag.veg },
    ],
  },
  {
    name: 'Rotiyan & Breads',
    description: 'Tawa rotis, tandoori rotis, naan & kulchas',
    sortOrder: 15,
    items: [
      {
        name: 'Tawa Roti',
        description: 'Plain / Butter',
        priceRupees: 20,
        vegTag: VegTag.veg,
        variants: [
          { name: 'Plain', priceDeltaPaise: 0 },
          { name: 'Butter', priceDeltaPaise: 500 },
        ],
      },
      {
        name: 'Tandoori Roti',
        description: 'Plain / Butter',
        priceRupees: 20,
        vegTag: VegTag.veg,
        variants: [
          { name: 'Plain', priceDeltaPaise: 0 },
          { name: 'Butter', priceDeltaPaise: 500 },
        ],
      },
      { name: 'Naan (Butter)', priceRupees: 69, vegTag: VegTag.veg },
      { name: 'Garlic Naan', priceRupees: 79, vegTag: VegTag.veg },
      { name: 'Garlic Cheese Naan', priceRupees: 99, vegTag: VegTag.veg },
      { name: 'Kashmiri Naan', priceRupees: 99, vegTag: VegTag.veg },
      { name: 'Paneer Kulcha', priceRupees: 79, vegTag: VegTag.veg },
      { name: 'Masala Kulcha', priceRupees: 79, vegTag: VegTag.veg },
    ],
  },
  {
    name: 'Fried Rice',
    description: 'Wok-tossed aromatic fried rice',
    sortOrder: 16,
    items: [
      {
        name: 'Veg Fried Rice',
        priceRupees: 179,
        vegTag: VegTag.veg,
        addons: FRIED_RICE_ADDONS,
      },
      {
        name: 'Burnt Garlic Fried Rice (Special)',
        priceRupees: 199,
        vegTag: VegTag.veg,
        addons: FRIED_RICE_ADDONS,
      },
      {
        name: 'Chicken Fried Rice',
        priceRupees: 199,
        vegTag: VegTag.non_veg,
        addons: FRIED_RICE_ADDONS,
      },
      {
        name: 'Mix Veg Fried Rice',
        priceRupees: 199,
        vegTag: VegTag.veg,
        addons: FRIED_RICE_ADDONS,
      },
      {
        name: 'Non Veg Mix Fried Rice',
        priceRupees: 199,
        vegTag: VegTag.non_veg,
        addons: FRIED_RICE_ADDONS,
      },
    ],
  },
  {
    name: 'Rice & Biryani',
    description: 'Basmati rice, pulao & biryanis (served with raita)',
    sortOrder: 17,
    items: [
      {
        name: 'Steam Rice',
        priceRupees: 69,
        vegTag: VegTag.veg,
        variants: [
          { name: 'Half', priceDeltaPaise: 0 },
          { name: 'Full', priceDeltaPaise: 3000 },
        ],
      },
      { name: 'Jeera Rice', priceRupees: 109, vegTag: VegTag.veg },
      {
        name: 'Pulao (Veg / Paneer / Green Peas)',
        priceRupees: 189,
        vegTag: VegTag.veg,
        variants: CHOICE_VARIANTS([
          'Veg Pulao',
          'Paneer Pulao',
          'Green Peas Pulao',
        ]),
      },
      {
        name: 'Veg Biryani (Veg / Paneer / Mushroom)',
        description: 'Served with raita',
        priceRupees: 189,
        vegTag: VegTag.veg,
        supportsSpiceLevel: true,
        variants: CHOICE_VARIANTS([
          'Veg Biryani',
          'Paneer Biryani',
          'Mushroom Biryani',
        ]),
      },
      {
        name: 'Egg Biryani',
        description: 'Served with raita',
        priceRupees: 189,
        vegTag: VegTag.egg,
        supportsSpiceLevel: true,
      },
      {
        name: 'Chicken Biryani',
        description: 'Served with raita',
        priceRupees: 239,
        vegTag: VegTag.non_veg,
        supportsSpiceLevel: true,
      },
      {
        name: 'Chicken Tandoori Biryani',
        description: 'Served with raita',
        priceRupees: 269,
        vegTag: VegTag.non_veg,
        supportsSpiceLevel: true,
      },
      {
        name: 'Mutton Biryani',
        description: 'Served with raita',
        priceRupees: 279,
        vegTag: VegTag.non_veg,
        supportsSpiceLevel: true,
      },
    ],
  },
  {
    name: 'Indian Main Course (Veg & Specials)',
    description: 'Classic vegetarian curries, mushroom & specials',
    sortOrder: 18,
    items: [
      { name: 'Chana Masala', priceRupees: 159, vegTag: VegTag.veg },
      {
        name: 'Mix Veg (Masala / Jhal Fry / Do Payaza / Kadhai / Handi)',
        priceRupees: 189,
        vegTag: VegTag.veg,
        variants: CHOICE_VARIANTS([
          'Masala',
          'Jhal Fry',
          'Do Payaza',
          'Kadhai',
          'Handi',
        ]),
      },
      { name: 'Mushroom Curry', priceRupees: 199, vegTag: VegTag.veg },
      {
        name: 'Mushroom Do Pyaza / Kadhai (Spicy)',
        priceRupees: 249,
        vegTag: VegTag.veg,
        supportsSpiceLevel: true,
        variants: CHOICE_VARIANTS(['Do Pyaza', 'Kadhai (Spicy)']),
      },
      { name: 'Mushroom Butter Masala', priceRupees: 249, vegTag: VegTag.veg },
      {
        name: 'Mushroom Lababdar / Chatpata',
        priceRupees: 249,
        vegTag: VegTag.veg,
        variants: CHOICE_VARIANTS(['Lababdar', 'Chatpata']),
      },
      { name: 'Mushroom Dehati', priceRupees: 249, vegTag: VegTag.veg, supportsSpiceLevel: true },
      { name: 'Soya Chap Masala', priceRupees: 229, vegTag: VegTag.veg },
      {
        name: 'Paneer Tikka Butter Masala / Masala',
        priceRupees: 279,
        vegTag: VegTag.veg,
        variants: CHOICE_VARIANTS([
          'Paneer Tikka Butter Masala',
          'Paneer Tikka Masala',
        ]),
      },
      { name: 'Kaju Curry', priceRupees: 279, vegTag: VegTag.veg },
      { name: 'Mushroom Tikka Butter Masala', priceRupees: 279, vegTag: VegTag.veg },
      { name: 'Mangalam Afghani Veg Special', priceRupees: 279, vegTag: VegTag.veg },
    ],
  },
  {
    name: 'Aloo, Bhujia & Palak',
    description: 'Homestyle potato, crispy bhujia & spinach specialties',
    sortOrder: 19,
    items: [
      {
        name: 'Aloo (Jeera / Do Pyaza / Dum / Palak / Matar / Gobhi)',
        priceRupees: 129,
        vegTag: VegTag.veg,
        variants: CHOICE_VARIANTS([
          'Aloo Jeera',
          'Aloo Do Pyaza',
          'Aloo Dum',
          'Aloo Palak',
          'Aloo Matar',
          'Aloo Gobhi',
        ]),
      },
      {
        name: 'Bhujia (Aloo / Gobhi / Patal / Bhindi)',
        priceRupees: 129,
        vegTag: VegTag.veg,
        variants: CHOICE_VARIANTS([
          'Aloo Bhujia',
          'Gobhi Bhujia',
          'Patal Bhujia',
          'Bhindi Bhujia',
        ]),
      },
      {
        name: 'Palak (Corn / Matar / Paneer)',
        priceRupees: 199,
        vegTag: VegTag.veg,
        variants: CHOICE_VARIANTS(['Palak Corn', 'Palak Matar', 'Palak Paneer']),
      },
    ],
  },
  {
    name: 'Paneer Main Course',
    description: 'Rich cottage cheese gravies & classics',
    sortOrder: 20,
    items: [
      { name: 'Matar Paneer', priceRupees: 199, vegTag: VegTag.veg },
      {
        name: 'Paneer Do Pyaza / Kadhai (Spicy)',
        priceRupees: 239,
        vegTag: VegTag.veg,
        supportsSpiceLevel: true,
        variants: CHOICE_VARIANTS(['Paneer Do Pyaza', 'Paneer Kadhai (Spicy)']),
      },
      { name: 'Paneer Keema', priceRupees: 249, vegTag: VegTag.veg },
      {
        name: 'Paneer Lababdar / Chatpata',
        priceRupees: 249,
        vegTag: VegTag.veg,
        variants: CHOICE_VARIANTS(['Lababdar', 'Chatpata']),
      },
      { name: 'Shahi Paneer', priceRupees: 269, vegTag: VegTag.veg },
      {
        name: 'Paneer Butter Masala / Masala',
        priceRupees: 119,
        vegTag: VegTag.veg,
        variants: [
          { name: 'Half (Butter Masala)', priceDeltaPaise: 0 },
          { name: 'Half (Masala)', priceDeltaPaise: 0 },
          { name: 'Full (Butter Masala)', priceDeltaPaise: 10000 },
          { name: 'Full (Masala)', priceDeltaPaise: 10000 },
        ],
      },
    ],
  },
  {
    name: 'Egg & Chicken Main Course',
    description: 'Homestyle egg & chicken gravies',
    sortOrder: 21,
    items: [
      {
        name: 'Omlet / Bhurji',
        priceRupees: 59,
        vegTag: VegTag.egg,
        variants: CHOICE_VARIANTS(['Omlet', 'Bhurji']),
      },
      {
        name: 'Egg Curry / Masala / Butter Masala',
        priceRupees: 119,
        vegTag: VegTag.egg,
        variants: CHOICE_VARIANTS(['Egg Curry', 'Egg Masala', 'Egg Butter Masala']),
      },
      {
        name: 'Chicken Curry',
        priceRupees: 179,
        vegTag: VegTag.non_veg,
        supportsSpiceLevel: true,
        variants: [
          { name: 'Half', priceDeltaPaise: 0 },
          { name: 'Full', priceDeltaPaise: 18000 },
        ],
      },
      {
        name: 'Chicken Do Payaza / Kadhai',
        priceRupees: 189,
        vegTag: VegTag.non_veg,
        supportsSpiceLevel: true,
        variants: [
          { name: 'Half (Do Payaza)', priceDeltaPaise: 0 },
          { name: 'Half (Kadhai)', priceDeltaPaise: 0 },
          { name: 'Full (Do Payaza)', priceDeltaPaise: 19000 },
          { name: 'Full (Kadhai)', priceDeltaPaise: 19000 },
        ],
      },
      {
        name: 'Chicken Masala with Egg',
        priceRupees: 199,
        vegTag: VegTag.non_veg,
        variants: [
          { name: 'Half', priceDeltaPaise: 0 },
          { name: 'Full', priceDeltaPaise: 18000 },
        ],
      },
      {
        name: 'Chicken Dehati Poultry',
        priceRupees: 379,
        vegTag: VegTag.non_veg,
        supportsSpiceLevel: true,
        variants: [
          { name: 'Half', priceDeltaPaise: 0 },
          { name: 'Full', priceDeltaPaise: 32000 },
        ],
      },
      {
        name: 'Tawa Chicken / Bhuna Chicken',
        priceRupees: 329,
        vegTag: VegTag.non_veg,
        variants: CHOICE_VARIANTS(['Tawa Chicken', 'Bhuna Chicken']),
      },
      { name: 'Chicken Afghani Masala', priceRupees: 329, vegTag: VegTag.non_veg },
      {
        name: 'Chicken Kassa / Patiala / Handi',
        priceRupees: 389,
        vegTag: VegTag.non_veg,
        variants: CHOICE_VARIANTS([
          'Chicken Kassa',
          'Chicken Patiala',
          'Chicken Handi',
        ]),
      },
      {
        name: 'Chicken Tikka Masala / Butter Masala (6 Pc)',
        priceRupees: 369,
        vegTag: VegTag.non_veg,
        variants: CHOICE_VARIANTS([
          'Chicken Tikka Masala (6 Pc)',
          'Chicken Tikka Butter Masala (6 Pc)',
        ]),
      },
      {
        name: 'Chicken Butter Masala',
        priceRupees: 199,
        vegTag: VegTag.non_veg,
        variants: [
          { name: 'Half', priceDeltaPaise: 0 },
          { name: 'Full', priceDeltaPaise: 18000 },
        ],
      },
      { name: 'Dehati Chicken from Desi Murga', priceRupees: 859, vegTag: VegTag.non_veg },
      { name: 'Chicken Kali Mirch', priceRupees: 399, vegTag: VegTag.non_veg },
      { name: 'Pot Kaleji Masala', priceRupees: 299, vegTag: VegTag.non_veg },
    ],
  },
  {
    name: 'Special Chicken, Mutton & Kofta',
    description: 'Chef special chicken dishes, mutton corner & koftas',
    sortOrder: 22,
    items: [
      { name: 'Chicken Angara', priceRupees: 385, vegTag: VegTag.non_veg, supportsSpiceLevel: true },
      { name: 'Chicken Murgh Musallam', priceRupees: 385, vegTag: VegTag.non_veg },
      { name: 'Chicken Ghee Roast', priceRupees: 385, vegTag: VegTag.non_veg },
      { name: 'Chicken Changezi', priceRupees: 385, vegTag: VegTag.non_veg },
      {
        name: 'Mutton Tash / Mutton Curry',
        priceRupees: 339,
        vegTag: VegTag.non_veg,
        variants: CHOICE_VARIANTS(['Mutton Tash', 'Mutton Curry']),
      },
      {
        name: 'Mutton Roganjosh / Special Mutton Dehati',
        priceRupees: 359,
        vegTag: VegTag.non_veg,
        variants: CHOICE_VARIANTS([
          'Mutton Roganjosh',
          'Special Mutton Dehati',
        ]),
      },
      {
        name: 'Kofta (Malai / Veg / Paneer)',
        priceRupees: 299,
        vegTag: VegTag.veg,
        variants: CHOICE_VARIANTS(['Malai Kofta', 'Veg Kofta', 'Paneer Kofta']),
      },
    ],
  },
  {
    name: 'Thali',
    description: 'Complete Indian platter meal',
    sortOrder: 23,
    items: [
      {
        name: 'Special Veg Thali',
        description:
          'Mix veg, Paneer butter masala, dal makhani, naan, jeera rice, green salad and Gulabjamun',
        priceRupees: 249,
        vegTag: VegTag.veg,
      },
    ],
  },
  {
    name: 'Sweets & Desserts',
    description: 'Traditional & baked desserts',
    sortOrder: 24,
    items: [
      { name: 'Hot Gulab Jamun', priceRupees: 30, vegTag: VegTag.veg },
      { name: 'Hot Gulab Jamun with Ice Cream', priceRupees: 50, vegTag: VegTag.veg },
      { name: 'Cup Cakes', priceRupees: 50, vegTag: VegTag.veg },
      { name: 'Brownie with Ice Cream', priceRupees: 149, vegTag: VegTag.veg },
    ],
  },
];
