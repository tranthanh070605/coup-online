'use strict';

// Fruits & Produce catalog for animal-guess (topic: 'fruits').
// 40 items backed immediately by Microsoft Fluent Emoji 3D assets (fluentDir set)
// + 36 Vietnamese/tropical & popular fruits (fluentDir: null, ready for glossy-3D AI art).
const FRUITS = [
  // === 21 FRUITS WITH FLUENT EMOJI 3D ===
  { id: 'fruit-red-apple', name: 'Táo đỏ', en: 'red apple', emoji: '🍎', mythical: false, fluentDir: 'Red apple' },
  { id: 'fruit-green-apple', name: 'Táo xanh', en: 'green apple', emoji: '🍏', mythical: false, fluentDir: 'Green apple' },
  { id: 'fruit-pear', name: 'Lê', en: 'pear', emoji: '🍐', mythical: false, fluentDir: 'Pear' },
  { id: 'fruit-tangerine', name: 'Quýt', en: 'tangerine orange', emoji: '🍊', mythical: false, fluentDir: 'Tangerine' },
  { id: 'fruit-lemon', name: 'Chanh vàng', en: 'lemon', emoji: '🍋', mythical: false, fluentDir: 'Lemon' },
  { id: 'fruit-lime', name: 'Chanh xanh', en: 'lime', emoji: '🍋‍🟩', mythical: false, fluentDir: 'Lime' },
  { id: 'fruit-banana', name: 'Chuối', en: 'banana', emoji: '🍌', mythical: false, fluentDir: 'Banana' },
  { id: 'fruit-watermelon', name: 'Dưa hấu', en: 'watermelon slice', emoji: '🍉', mythical: false, fluentDir: 'Watermelon' },
  { id: 'fruit-grapes', name: 'Nho', en: 'bunch of grapes', emoji: '🍇', mythical: false, fluentDir: 'Grapes' },
  { id: 'fruit-strawberry', name: 'Dâu tây', en: 'strawberry', emoji: '🍓', mythical: false, fluentDir: 'Strawberry' },
  { id: 'fruit-blueberries', name: 'Việt quất', en: 'blueberries', emoji: '🫐', mythical: false, fluentDir: 'Blueberries' },
  { id: 'fruit-melon', name: 'Dưa lưới', en: 'honeydew melon', emoji: '🍈', mythical: false, fluentDir: 'Melon' },
  { id: 'fruit-cherries', name: 'Anh đào', en: 'cherries', emoji: '🍒', mythical: false, fluentDir: 'Cherries' },
  { id: 'fruit-peach', name: 'Đào', en: 'peach', emoji: '🍑', mythical: false, fluentDir: 'Peach' },
  { id: 'fruit-mango', name: 'Xoài', en: 'mango', emoji: '🥭', mythical: false, fluentDir: 'Mango' },
  { id: 'fruit-pineapple', name: 'Dứa', en: 'pineapple', emoji: '🍍', mythical: false, fluentDir: 'Pineapple' },
  { id: 'fruit-coconut', name: 'Dừa', en: 'coconut', emoji: '🥥', mythical: false, fluentDir: 'Coconut' },
  { id: 'fruit-kiwi', name: 'Kiwi', en: 'kiwi fruit', emoji: '🥝', mythical: false, fluentDir: 'Kiwi fruit' },
  { id: 'fruit-avocado', name: 'Bơ', en: 'avocado', emoji: '🥑', mythical: false, fluentDir: 'Avocado' },
  { id: 'fruit-olive', name: 'Ô liu', en: 'olive', emoji: '🫒', mythical: false, fluentDir: 'Olive' },
  { id: 'fruit-tomato', name: 'Cà chua', en: 'tomato', emoji: '🍅', mythical: false, fluentDir: 'Tomato' },

  // === 19 VEGETABLES / NUTS / MUSHROOMS WITH FLUENT EMOJI 3D ===
  { id: 'fruit-eggplant', name: 'Cà tím', en: 'eggplant', emoji: '🍆', mythical: false, fluentDir: 'Eggplant' },
  { id: 'fruit-cucumber', name: 'Dưa chuột', en: 'cucumber', emoji: '🥒', mythical: false, fluentDir: 'Cucumber' },
  { id: 'fruit-bell-pepper', name: 'Ớt chuông', en: 'bell pepper', emoji: '🫑', mythical: false, fluentDir: 'Bell pepper' },
  { id: 'fruit-hot-pepper', name: 'Ớt cay', en: 'red chili pepper', emoji: '🌶️', mythical: false, fluentDir: 'Hot pepper' },
  { id: 'fruit-corn', name: 'Ngô', en: 'ear of corn', emoji: '🌽', mythical: false, fluentDir: 'Ear of corn' },
  { id: 'fruit-carrot', name: 'Cà rốt', en: 'carrot', emoji: '🥕', mythical: false, fluentDir: 'Carrot' },
  { id: 'fruit-broccoli', name: 'Súp lơ xanh', en: 'broccoli', emoji: '🥦', mythical: false, fluentDir: 'Broccoli' },
  { id: 'fruit-leafy-green', name: 'Rau cải', en: 'leafy green vegetable', emoji: '🥬', mythical: false, fluentDir: 'Leafy green' },
  { id: 'fruit-potato', name: 'Khoai tây', en: 'potato', emoji: '🥔', mythical: false, fluentDir: 'Potato' },
  { id: 'fruit-sweet-potato', name: 'Khoai lang', en: 'roasted sweet potato', emoji: '🍠', mythical: false, fluentDir: 'Roasted sweet potato' },
  { id: 'fruit-garlic', name: 'Tỏi', en: 'garlic', emoji: '🧄', mythical: false, fluentDir: 'Garlic' },
  { id: 'fruit-onion', name: 'Hành tây', en: 'onion', emoji: '🧅', mythical: false, fluentDir: 'Onion' },
  { id: 'fruit-ginger', name: 'Gừng', en: 'ginger root', emoji: '🫚', mythical: false, fluentDir: 'Ginger root' },
  { id: 'fruit-pea-pod', name: 'Đậu Hà Lan', en: 'green pea pod', emoji: '🫛', mythical: false, fluentDir: 'Pea pod' },
  { id: 'fruit-beans', name: 'Đậu đỏ', en: 'red beans', emoji: '🫘', mythical: false, fluentDir: 'Beans' },
  { id: 'fruit-peanuts', name: 'Đậu phộng', en: 'peanuts', emoji: '🥜', mythical: false, fluentDir: 'Peanuts' },
  { id: 'fruit-chestnut', name: 'Hạt dẻ', en: 'chestnut', emoji: '🌰', mythical: false, fluentDir: 'Chestnut' },
  { id: 'fruit-brown-mushroom', name: 'Nấm nâu', en: 'brown mushroom', emoji: '🍄‍🟫', mythical: false, fluentDir: 'Brown mushroom' },
  { id: 'fruit-mushroom', name: 'Nấm đỏ', en: 'red spotted mushroom', emoji: '🍄', mythical: false, fluentDir: 'Mushroom' },

  // === 36 VIETNAMESE / TROPICAL & POPULAR FRUITS (READY FOR GLOSSY-3D AI ART) ===
  { id: 'fruit-durian', name: 'Sầu riêng', en: 'spiky durian fruit', emoji: '🍈', mythical: false, fluentDir: null },
  { id: 'fruit-mangosteen', name: 'Măng cụt', en: 'purple mangosteen fruit with white segments', emoji: '🍇', mythical: false, fluentDir: null },
  { id: 'fruit-dragon-fruit', name: 'Thanh long', en: 'pink dragon fruit pitaya', emoji: '🐉', mythical: false, fluentDir: null },
  { id: 'fruit-jackfruit', name: 'Mít', en: 'large yellow-green jackfruit', emoji: '🍈', mythical: false, fluentDir: null },
  { id: 'fruit-rambutan', name: 'Chôm chôm', en: 'red hairy rambutan fruit', emoji: '🍓', mythical: false, fluentDir: null },
  { id: 'fruit-lychee', name: 'Vải', en: 'red bumpy lychee fruit', emoji: '🍒', mythical: false, fluentDir: null },
  { id: 'fruit-longan', name: 'Nhãn', en: 'round light-brown longan fruit', emoji: '🟤', mythical: false, fluentDir: null },
  { id: 'fruit-guava', name: 'Ổi', en: 'green guava fruit cut showing pink inside', emoji: '🍏', mythical: false, fluentDir: null },
  { id: 'fruit-papaya', name: 'Đu đủ', en: 'orange papaya fruit sliced open with black seeds', emoji: '🥭', mythical: false, fluentDir: null },
  { id: 'fruit-pomegranate', name: 'Lựu', en: 'red pomegranate with ruby seeds', emoji: '🍎', mythical: false, fluentDir: null },
  { id: 'fruit-plum', name: 'Mận', en: 'glossy purple plum fruit', emoji: '🍑', mythical: false, fluentDir: null },
  { id: 'fruit-starfruit', name: 'Khế', en: 'golden yellow starfruit carambola', emoji: '⭐', mythical: false, fluentDir: null },
  { id: 'fruit-pomelo', name: 'Bưởi', en: 'large pale green pomelo citrus fruit', emoji: '🍊', mythical: false, fluentDir: null },
  { id: 'fruit-passion-fruit', name: 'Chanh dây', en: 'purple passion fruit halved with yellow pulp', emoji: '🟣', mythical: false, fluentDir: null },
  { id: 'fruit-soursop', name: 'Mãng cầu xiêm', en: 'spiky green soursop graviola fruit', emoji: '🍈', mythical: false, fluentDir: null },
  { id: 'fruit-custard-apple', name: 'Na', en: 'green scaly custard apple sugar apple', emoji: '🍏', mythical: false, fluentDir: null },
  { id: 'fruit-persimmon', name: 'Hồng giòn', en: 'bright orange persimmon fruit', emoji: '🍊', mythical: false, fluentDir: null },
  { id: 'fruit-fig', name: 'Sung', en: 'purple fig fruit halved showing pink interior', emoji: '🟣', mythical: false, fluentDir: null },
  { id: 'fruit-apricot', name: 'Mơ', en: 'golden orange apricot fruit', emoji: '🍑', mythical: false, fluentDir: null },
  { id: 'fruit-raspberry', name: 'Mâm xôi đỏ', en: 'red raspberry berry', emoji: '🍓', mythical: false, fluentDir: null },
  { id: 'fruit-blackberry', name: 'Mâm xôi đen', en: 'dark purple blackberry', emoji: '🫐', mythical: false, fluentDir: null },
  { id: 'fruit-cranberry', name: 'Nam việt quất', en: 'glossy red cranberries', emoji: '🍒', mythical: false, fluentDir: null },
  { id: 'fruit-cantaloupe', name: 'Dưa vàng', en: 'orange cantaloupe melon slice', emoji: '🍈', mythical: false, fluentDir: null },
  { id: 'fruit-sapodilla', name: 'Hồng xiêm', en: 'brown oval sapodilla fruit', emoji: '🥔', mythical: false, fluentDir: null },
  { id: 'fruit-star-apple', name: 'Vú sữa', en: 'smooth purple-green star apple caimito', emoji: '🟣', mythical: false, fluentDir: null },
  { id: 'fruit-rose-apple', name: 'Roi', en: 'bell-shaped pink rose apple wax jambu', emoji: '🍎', mythical: false, fluentDir: null },
  { id: 'fruit-kumquat', name: 'Quất', en: 'small bright orange kumquat citrus', emoji: '🍊', mythical: false, fluentDir: null },
  { id: 'fruit-tamarind', name: 'Me', en: 'curved brown tamarind pod', emoji: '🥜', mythical: false, fluentDir: null },
  { id: 'fruit-ambarella', name: 'Quả cóc', en: 'oval green ambarella fruit', emoji: '🍏', mythical: false, fluentDir: null },
  { id: 'fruit-jujube', name: 'Táo tàu', en: 'small glossy reddish-brown jujube fruit', emoji: '🍎', mythical: false, fluentDir: null },
  { id: 'fruit-mulberry', name: 'Dâu tằm', en: 'dark purple oblong mulberry', emoji: '🫐', mythical: false, fluentDir: null },
  { id: 'fruit-date', name: 'Chà là', en: 'glossy brown date fruit', emoji: '🟤', mythical: false, fluentDir: null },
  { id: 'fruit-gooseberry', name: 'Chùm ruột', en: 'cluster of pale yellow-green gooseberries', emoji: '🍇', mythical: false, fluentDir: null },
  { id: 'fruit-salak', name: 'Trái da rắn', en: 'scaly reddish-brown salak snake fruit', emoji: '🌰', mythical: false, fluentDir: null },
  { id: 'fruit-pumpkin', name: 'Bí ngô', en: 'orange ribbed pumpkin', emoji: '🎃', mythical: false, fluentDir: null },
  { id: 'fruit-cabbage', name: 'Bắp cải', en: 'round green cabbage', emoji: '🥬', mythical: false, fluentDir: null },
];

const FRUITS_BY_ID = new Map(FRUITS.map((f) => [f.id, f]));

function getFruitById(id) {
  return FRUITS_BY_ID.get(id) || null;
}

function getFruitPublic(fruit) {
  if (!fruit) return null;
  return {
    id: fruit.id,
    name: fruit.name,
    emoji: fruit.emoji,
    mythical: false,
  };
}

module.exports = {
  FRUITS,
  FRUITS_BY_ID,
  getFruitById,
  getFruitPublic,
};
