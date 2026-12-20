'use strict';

/**
 * Kho từ vựng song ngữ Anh–Việt (Oxford 3000 thông dụng, A1–B2) cho Codenames.
 * 10 chủ đề × >200 từ (tổng >2.200 từ duy nhất), không trùng `en` và không trùng `vi` trên toàn kho.
 * Dữ liệu mở rộng đặt trong `game/codenames/vocab/<topic>.js`.
 * Mỗi mục: [en, ipa, pos, vi, level, example]
 */

const CN_TOPICS = [
  { id: 'nature', name: 'Thiên nhiên & Thời tiết', icon: '🌿', description: 'Bầu trời, khí hậu, biển cả, núi rừng & thiên tai.' },
  { id: 'animals', name: 'Động vật', icon: '🐾', description: 'Thú cưng, thú rừng, chim muông, sinh vật biển & côn trùng.' },
  { id: 'food', name: 'Ẩm thực & Đồ uống', icon: '🍎', description: 'Trái cây, món ăn, gia vị & đồ uống hàng ngày.' },
  { id: 'body_health', name: 'Cơ thể & Sức khỏe', icon: '💪', description: 'Bộ phận cơ thể, y tế, giấc ngủ & thể trạng.' },
  { id: 'home_objects', name: 'Nhà cửa & Đồ vật', icon: '🏠', description: 'Phòng ốc, nội thất, quần áo & vật dụng quen thuộc.' },
  { id: 'places_travel', name: 'Địa điểm & Du lịch', icon: '🗺️', description: 'Thành phố, giao thông, công trình & địa danh.' },
  { id: 'people_jobs', name: 'Con người & Nghề nghiệp', icon: '👔', description: 'Gia đình, bạn bè, ngành nghề & vai trò xã hội.' },
  { id: 'school_work', name: 'Học tập, Công việc & Công nghệ', icon: '💼', description: 'Trường học, văn phòng, tiền bạc & thiết bị số.' },
  { id: 'actions_sports', name: 'Hành động & Thể thao', icon: '⚡', description: 'Động từ phổ biến, trò chơi, nghệ thuật & vận động.' },
  { id: 'abstract_life', name: 'Cảm xúc, Thời gian & Khái niệm', icon: '💡', description: 'Tính từ, cảm xúc, thời gian, màu sắc & ý tưởng.' },
];

const CN_LEVELS = [
  { id: 'all', name: 'Tất cả Oxford 3000', shortName: 'Tất cả' },
  { id: 'A1', name: 'A1 • Cơ bản', shortName: 'A1' },
  { id: 'A2', name: 'A2 • Thông dụng', shortName: 'A2' },
  { id: 'B1', name: 'B1 • Trung cấp', shortName: 'B1' },
  { id: 'B2', name: 'B2 • Nâng cao', shortName: 'B2' },
];

const CN_RAW_WORDS = {
  nature: [
    ['Sun', '/sʌn/', 'n', 'Mặt trời', 'A1', 'The sun rises early in summer.'],
    ['Moon', '/muːn/', 'n', 'Mặt trăng', 'A1', 'Look at the bright full moon tonight.'],
    ['Star', '/stɑːr/', 'n', 'Ngôi sao', 'A1', 'Every star shines in the dark sky.'],
    ['Sky', '/skaɪ/', 'n', 'Bầu trời', 'A1', 'The morning sky is clear and blue.'],
    ['Cloud', '/klaʊd/', 'n', 'Đám mây', 'A1', 'A dark cloud covered the sun.'],
    ['Rain', '/reɪn/', 'n', 'Cơn mưa', 'A1', 'Heavy rain fell all afternoon.'],
    ['Snow', '/snəʊ/', 'n', 'Tuyết', 'A1', 'Children love playing in the fresh snow.'],
    ['Wind', '/wɪnd/', 'n', 'Cơn gió', 'A1', 'A cool wind blew across the beach.'],
    ['Storm', '/stɔːrm/', 'n', 'Cơn bão', 'A2', 'We stayed indoors during the storm.'],
    ['Thunder', '/ˈθʌndər/', 'n', 'Sấm sét', 'B1', 'Loud thunder woke the whole neighborhood.'],
    ['Lightning', '/ˈlaɪtnɪŋ/', 'n', 'Tia chớp', 'B1', 'A flash of lightning lit up the hills.'],
    ['Rainbow', '/ˈreɪnbəʊ/', 'n', 'Cầu vồng', 'A2', 'A colorful rainbow appeared after the rain.'],
    ['Fog', '/fɒɡ/', 'n', 'Sương mù', 'B1', 'Thick fog hid the mountain road.'],
    ['Ice', '/aɪs/', 'n', 'Băng đá', 'A1', 'Add some ice to your cold drink.'],
    ['Fire', '/ˈfaɪər/', 'n', 'Ngọn lửa', 'A1', 'We sat around the warm camp fire.'],
    ['Water', '/ˈwɔːtər/', 'n', 'Nước', 'A1', 'Drink clean water every day.'],
    ['River', '/ˈrɪvər/', 'n', 'Dòng sông', 'A1', 'Boats sail slowly down the river.'],
    ['Lake', '/leɪk/', 'n', 'Hồ nước', 'A1', 'The lake is calm in the early morning.'],
    ['Sea', '/siː/', 'n', 'Biển cả', 'A1', 'They swam in the warm blue sea.'],
    ['Ocean', '/ˈəʊʃn/', 'n', 'Đại dương', 'A2', 'Whales travel across the deep ocean.'],
    ['Wave', '/weɪv/', 'n', 'Con sóng', 'A2', 'A big wave splashed onto the sand.'],
    ['Beach', '/biːtʃ/', 'n', 'Bãi biển', 'A1', 'We walked barefoot along the sandy beach.'],
    ['Sand', '/sænd/', 'n', 'Cát', 'A2', 'Kids built a tall castle out of sand.'],
    ['Island', '/ˈaɪlənd/', 'n', 'Hòn đảo', 'A1', 'They took a ferry to a small island.'],
    ['Mountain', '/ˈmaʊntən/', 'n', 'Ngọn núi', 'A1', 'Snow stays on top of the high mountain.'],
    ['Hill', '/hɪl/', 'n', 'Ngọn đồi', 'A1', 'Our house stands on a green hill.'],
    ['Valley', '/ˈvæli/', 'n', 'Thung lũng', 'B1', 'A quiet village lies in the valley.'],
    ['Forest', '/ˈfɒrɪst/', 'n', 'Khu rừng', 'A1', 'Tall pine trees fill the ancient forest.'],
    ['Tree', '/triː/', 'n', 'Cái cây', 'A1', 'Birds nested in the old mango tree.'],
    ['Leaf', '/liːf/', 'n', 'Chiếc lá', 'A2', 'A yellow leaf drifted to the ground.'],
    ['Flower', '/ˈflaʊər/', 'n', 'Bông hoa', 'A1', 'She put a fresh flower in the vase.'],
    ['Grass', '/ɡrɑːs/', 'n', 'Bãi cỏ', 'A1', 'We sat together on the soft grass.'],
    ['Seed', '/siːd/', 'n', 'Hạt giống', 'A2', 'Plant a seed and water it daily.'],
    ['Root', '/ruːt/', 'n', 'Rễ cây', 'B1', 'Deep roots keep the giant tree standing.'],
    ['Stone', '/stəʊn/', 'n', 'Viên đá', 'A2', 'He skipped a flat stone across the pond.'],
    ['Rock', '/rɒk/', 'n', 'Tảng đá', 'A2', 'Waves crashed against the coastal rock.'],
    ['Gold', '/ɡəʊld/', 'n', 'Vàng', 'A2', 'The crown was made of pure gold.'],
    ['Silver', '/ˈsɪlvər/', 'n', 'Bạc', 'A2', 'She wore a delicate silver necklace.'],
    ['Earth', '/ɜːrθ/', 'n', 'Trái đất', 'A2', 'The Earth orbits around the sun.'],
    ['Planet', '/ˈplænɪt/', 'n', 'Hành tinh', 'A2', 'Mars is known as the red planet.'],
    ['Space', '/speɪs/', 'n', 'Vũ trụ', 'A2', 'Astronauts float freely in outer space.'],
    ['Desert', '/ˈdezərt/', 'n', 'Sa mạc', 'A2', 'Camels can cross the dry desert easily.'],
    ['Jungle', '/ˈdʒʌŋɡl/', 'n', 'Rừng rậm', 'B1', 'Monkeys swing through the tropical jungle.'],
    ['Wood', '/wʊd/', 'n', 'Gỗ', 'A1', 'This sturdy table is made of wood.'],
    ['Smoke', '/sməʊk/', 'n', 'Khói', 'A2', 'Gray smoke rose from the chimney.'],
    ['Shadow', '/ˈʃædəʊ/', 'n', 'Cái bóng', 'B1', 'Long shadows stretched across the street.'],
    ['Dust', '/dʌst/', 'n', 'Bụi bẩn', 'B1', 'Wipe the dust off the bookshelf.'],
    ['Air', '/eər/', 'n', 'Không khí', 'A1', 'Open the window for some fresh air.'],
    ['Heat', '/hiːt/', 'n', 'Sức nóng', 'A2', 'The midday heat made everyone thirsty.'],
    ['Flood', '/flʌd/', 'n', 'Trận lụt', 'B1', 'Heavy storms caused a sudden flood.'],
    ['Earthquake', '/ˈɜːrθkweɪk/', 'n', 'Động đất', 'B1', 'The earthquake shook buildings for ten seconds.'],
    ['Cave', '/keɪv/', 'n', 'Hang động', 'B1', 'Explorers carried flashlights into the dark cave.'],
    ['Waterfall', '/ˈwɔːtərfɔːl/', 'n', 'Thác nước', 'B1', 'The hidden waterfall sounded like thunder.'],
    ['Season', '/ˈsiːzn/', 'n', 'Mùa trong năm', 'A1', 'Autumn is my favorite season of the year.'],
    ['Climate', '/ˈklaɪmət/', 'n', 'Khí hậu', 'B1', 'The coastal climate stays mild all year.'],
  ],

  animals: [
    ['Dog', '/dɒɡ/', 'n', 'Con chó', 'A1', 'The friendly dog wagged its tail happily.'],
    ['Cat', '/kæt/', 'n', 'Con mèo', 'A1', 'Our cat loves sleeping on the sofa.'],
    ['Bird', '/bɜːrd/', 'n', 'Con chim', 'A1', 'A small bird sang outside my window.'],
    ['Fish', '/fɪʃ/', 'n', 'Con cá', 'A1', 'Bright fish swim near the coral reef.'],
    ['Horse', '/hɔːrs/', 'n', 'Con ngựa', 'A1', 'The white horse galloped across the field.'],
    ['Cow', '/kaʊ/', 'n', 'Con bò', 'A1', 'A dairy cow grazes in the green meadow.'],
    ['Pig', '/pɪɡ/', 'n', 'Con lợn', 'A1', 'The pink pig rolled in cool mud.'],
    ['Sheep', '/ʃiːp/', 'n', 'Con cừu', 'A1', 'A flock of sheep walked up the hill.'],
    ['Chicken', '/ˈtʃɪkɪn/', 'n', 'Con gà', 'A1', 'We keep five chickens in the backyard.'],
    ['Duck', '/dʌk/', 'n', 'Con vịt', 'A1', 'Two ducks paddled across the quiet pond.'],
    ['Mouse', '/maʊs/', 'n', 'Con chuột', 'A1', 'A tiny mouse hid behind the kitchen box.'],
    ['Rabbit', '/ˈræbɪt/', 'n', 'Con thỏ', 'A1', 'The white rabbit nibbled on a carrot.'],
    ['Bear', '/beər/', 'n', 'Con gấu', 'A2', 'A brown bear caught salmon in the stream.'],
    ['Lion', '/ˈlaɪən/', 'n', 'Sư tử', 'A2', 'The lion is called the king of beasts.'],
    ['Tiger', '/ˈtaɪɡər/', 'n', 'Con hổ', 'A2', 'Orange and black stripes help a tiger hide.'],
    ['Elephant', '/ˈelɪfənt/', 'n', 'Con voi', 'A1', 'An elephant uses its trunk to drink water.'],
    ['Monkey', '/ˈmʌŋki/', 'n', 'Con khỉ', 'A1', 'The clever monkey peeled a ripe banana.'],
    ['Snake', '/sneɪk/', 'n', 'Con rắn', 'A2', 'A green snake slithered through the grass.'],
    ['Frog', '/frɒɡ/', 'n', 'Con ếch', 'A2', 'A frog jumped onto the lily pad.'],
    ['Turtle', '/ˈtɜːrtl/', 'n', 'Con rùa', 'A2', 'The sea turtle returned to the beach.'],
    ['Whale', '/weɪl/', 'n', 'Cá voi', 'A2', 'The blue whale is the largest animal alive.'],
    ['Shark', '/ʃɑːrk/', 'n', 'Cá mập', 'A2', 'A shark swam silently beneath the surface.'],
    ['Dolphin', '/ˈdɒlfɪn/', 'n', 'Cá heo', 'A2', 'Playful dolphins leaped beside our boat.'],
    ['Crab', '/kræb/', 'n', 'Con cua', 'B1', 'A red crab scurried sideways on the sand.'],
    ['Bee', '/biː/', 'n', 'Con ong', 'A2', 'A busy bee collected nectar from roses.'],
    ['Butterfly', '/ˈbʌtərflaɪ/', 'n', 'Con bướm', 'A2', 'A blue butterfly landed on my sleeve.'],
    ['Ant', '/ænt/', 'n', 'Con kiến', 'A2', 'An ant can carry food heavier than itself.'],
    ['Spider', '/ˈspaɪdər/', 'n', 'Con nhện', 'A2', 'The spider spun a web near the lamp.'],
    ['Wolf', '/wʊlf/', 'n', 'Con sói', 'B1', 'A lone wolf howled under the winter moon.'],
    ['Fox', '/fɒks/', 'n', 'Con cáo', 'B1', 'The red fox slipped quietly into the woods.'],
    ['Deer', '/dɪər/', 'n', 'Con hươu', 'B1', 'A shy deer drank water from the brook.'],
    ['Goat', '/ɡəʊt/', 'n', 'Con dê', 'A2', 'Mountain goats climb steep cliffs with ease.'],
    ['Camel', '/ˈkæml/', 'n', 'Lạc đà', 'B1', 'A camel stores energy to survive long journeys.'],
    ['Eagle', '/ˈiːɡl/', 'n', 'Đại bàng', 'B1', 'An eagle soared high above the canyon.'],
    ['Owl', '/aʊl/', 'n', 'Con cú', 'B1', 'The wise owl hunts quietly at night.'],
    ['Penguin', '/ˈpeŋɡwɪn/', 'n', 'Chim cánh cụt', 'A2', 'Penguins slide on ice and swim fast.'],
    ['Swan', '/swɒn/', 'n', 'Thiên nga', 'B1', 'A white swan glided smoothly across the lake.'],
    ['Bat', '/bæt/', 'n', 'Con dơi', 'B1', 'Bats fly out of the cave at dusk.'],
    ['Crocodile', '/ˈkrɒkədaɪl/', 'n', 'Cá sấu', 'B1', 'A crocodile waited near the muddy riverbank.'],
    ['Giraffe', '/dʒəˈrɑːf/', 'n', 'Hươu cao cổ', 'A2', 'The giraffe reached high leaves on the tree.'],
    ['Zebra', '/ˈzebrə/', 'n', 'Ngựa vằn', 'A2', 'Every zebra has a unique stripe pattern.'],
    ['Kangaroo', '/ˌkæŋɡəˈruː/', 'n', 'Chuột túi', 'B1', 'A kangaroo carries its baby in a pouch.'],
    ['Panda', '/ˈpændə/', 'n', 'Gấu trúc', 'A2', 'The giant panda spends hours eating bamboo.'],
    ['Octopus', '/ˈɒktəpəs/', 'n', 'Bạch tuộc', 'B1', 'An octopus has eight flexible arms.'],
    ['Dragon', '/ˈdræɡən/', 'n', 'Con rồng', 'B1', 'Legends tell of a fire-breathing dragon.'],
    ['Wing', '/wɪŋ/', 'n', 'Đôi cánh', 'A2', 'The injured bird could not lift its wing.'],
    ['Tail', '/teɪl/', 'n', 'Cái đuôi', 'A2', 'A squirrel balances with its bushy tail.'],
    ['Feather', '/ˈfeðər/', 'n', 'Lông vũ', 'B1', 'I found a soft white feather on the lawn.'],
    ['Nest', '/nest/', 'n', 'Tổ chim', 'B1', 'Three tiny eggs rested inside the nest.'],
    ['Pet', '/pet/', 'n', 'Thú cưng', 'A1', 'Having a pet teaches kids responsibility.'],
    ['Parrot', '/ˈpærət/', 'n', 'Con vẹt', 'B1', 'The green parrot repeated words clearly.'],
    ['Mosquito', '/məˈskiːtəʊ/', 'n', 'Con muỗi', 'B1', 'Close the screen door to block mosquitoes.'],
    ['Horsefly', '/ˈhɔːrsflaɪ/', 'n', 'Ruồi trâu', 'B1', 'A noisy horsefly buzzed around the barn.'],
    ['Seal', '/siːl/', 'n', 'Hải cẩu', 'B1', 'A playful seal clapped on the icy rock.'],
    ['Pigeon', '/ˈpɪdʒɪn/', 'n', 'Bồ câu', 'B1', 'People fed pigeons in the city square.'],
  ],

  food: [
    ['Bread', '/bred/', 'n', 'Bánh mì', 'A1', 'Fresh bread smells wonderful in the morning.'],
    ['Rice', '/raɪs/', 'n', 'Cơm gạo', 'A1', 'Steamed rice is served with almost every meal.'],
    ['Noodle', '/ˈnuːdl/', 'n', 'Sợi mì', 'A1', 'Hot beef noodle soup warms you up fast.'],
    ['Egg', '/eɡ/', 'n', 'Quả trứng', 'A1', 'I had a boiled egg for breakfast.'],
    ['Milk', '/mɪlk/', 'n', 'Sữa', 'A1', 'Pour cold milk over your cereal bowl.'],
    ['Cheese', '/tʃiːz/', 'n', 'Phô mai', 'A1', 'Melted cheese makes the sandwich taste rich.'],
    ['Butter', '/ˈbʌtər/', 'n', 'Bơ', 'A1', 'Spread soft butter on warm toast.'],
    ['Sugar', '/ˈʃʊɡər/', 'n', 'Đường', 'A1', 'Too much sugar is bad for your teeth.'],
    ['Salt', '/sɔːlt/', 'n', 'Muối', 'A1', 'Add a pinch of salt to the soup.'],
    ['Pepper', '/ˈpepər/', 'n', 'Hạt tiêu', 'A2', 'Black pepper gives the steak extra flavor.'],
    ['Honey', '/ˈhʌni/', 'n', 'Mật ong', 'A2', 'Warm tea with honey soothes a sore throat.'],
    ['Meat', '/miːt/', 'n', 'Thịt', 'A1', 'Grill the meat until it turns golden brown.'],
    ['Beef', '/biːf/', 'n', 'Thịt bò', 'A2', 'We ordered tender beef stew for dinner.'],
    ['Pork', '/pɔːrk/', 'n', 'Thịt lợn', 'A2', 'Roast pork goes well with pickled vegetables.'],
    ['Soup', '/suːp/', 'n', 'Món súp', 'A1', 'A bowl of hot soup feels comforting.'],
    ['Salad', '/ˈsæləd/', 'n', 'Rau trộn', 'A1', 'She ate a crisp green salad for lunch.'],
    ['Cake', '/keɪk/', 'n', 'Bánh ngọt', 'A1', 'We lit ten candles on the birthday cake.'],
    ['Cookie', '/ˈkʊki/', 'n', 'Bánh quy', 'A1', 'Have a chocolate chip cookie with milk.'],
    ['Chocolate', '/ˈtʃɒklət/', 'n', 'Sô-cô-la', 'A1', 'Dark chocolate tastes slightly bitter and sweet.'],
    ['Candy', '/ˈkændi/', 'n', 'Kẹo', 'A1', 'Kids received colorful candy on Halloween.'],
    ['Cream', '/kriːm/', 'n', 'Kem tươi', 'A2', 'Strawberries topped with whipped cream look great.'],
    ['Apple', '/ˈæpl/', 'n', 'Quả táo', 'A1', 'An apple a day keeps the doctor away.'],
    ['Banana', '/bəˈnɑːnə/', 'n', 'Quả chuối', 'A1', 'Athletes often eat a banana before running.'],
    ['Orange', '/ˈɒrɪndʒ/', 'n', 'Quả cam', 'A1', 'Squeeze a ripe orange for fresh juice.'],
    ['Lemon', '/ˈlemən/', 'n', 'Quả chanh', 'A2', 'Lemon juice adds bright sourness to seafood.'],
    ['Grape', '/ɡreɪp/', 'n', 'Quả nho', 'A2', 'Purple grapes hang from the wooden vine.'],
    ['Mango', '/ˈmæŋɡəʊ/', 'n', 'Quả xoài', 'A2', 'Sweet yellow mango is delicious in summer.'],
    ['Watermelon', '/ˈwɔːtərmelən/', 'n', 'Dưa hấu', 'A2', 'Cold watermelon slices refresh everyone at picnics.'],
    ['Strawberry', '/ˈstrɔːbəri/', 'n', 'Dâu tây', 'A2', 'Fresh strawberries grow well in cool hills.'],
    ['Coconut', '/ˈkəʊkənʌt/', 'n', 'Quả dừa', 'B1', 'Fresh coconut water is naturally sweet.'],
    ['Tomato', '/təˈmɑːtəʊ/', 'n', 'Cà chua', 'A1', 'Red tomatoes are the base of pasta sauce.'],
    ['Potato', '/pəˈteɪtəʊ/', 'n', 'Khoai tây', 'A1', 'Mashed potato is creamy and filling.'],
    ['Carrot', '/ˈkærət/', 'n', 'Cà rốt', 'A1', 'Chop each carrot into thin round slices.'],
    ['Onion', '/ˈʌnjən/', 'n', 'Hành tây', 'A2', 'Chopping a sharp onion can make you cry.'],
    ['Garlic', '/ˈɡɑːrlɪk/', 'n', 'Tỏi', 'B1', 'Fried garlic smells amazing in the pan.'],
    ['Mushroom', '/ˈmʌʃrʊm/', 'n', 'Nấm', 'B1', 'Wild mushrooms grow after rainy days.'],
    ['Corn', '/kɔːrn/', 'n', 'Ngô bắp', 'A2', 'Grilled sweet corn is a popular street snack.'],
    ['Bean', '/biːn/', 'n', 'Hạt đậu', 'A2', 'Coffee beans are roasted before grinding.'],
    ['Nut', '/nʌt/', 'n', 'Hạt khô', 'A2', 'Almonds and walnuts are healthy nuts.'],
    ['Coffee', '/ˈkɒfi/', 'n', 'Cà phê', 'A1', 'He drinks black coffee without sugar.'],
    ['Tea', '/tiː/', 'n', 'Trà', 'A1', 'Green tea helps you stay calm and focused.'],
    ['Juice', '/dʒuːs/', 'n', 'Nước ép', 'A1', 'Would you like apple or pineapple juice?'],
    ['Beer', '/bɪər/', 'n', 'Bia', 'A2', 'Friends shared cold beer at the barbecue.'],
    ['Wine', '/waɪn/', 'n', 'Rượu vang', 'A2', 'Red wine pairs nicely with grilled lamb.'],
    ['Oil', '/ɔɪl/', 'n', 'Dầu ăn', 'A2', 'Heat two spoons of olive oil first.'],
    ['Sauce', '/sɔːs/', 'n', 'Nước sốt', 'A2', 'Dip the spring rolls in sweet chili sauce.'],
    ['Pizza', '/ˈpiːtsə/', 'n', 'Bánh pizza', 'A1', 'We ordered a hot cheese pizza to share.'],
    ['Sandwich', '/ˈsænwɪtʃ/', 'n', 'Bánh kẹp', 'A1', 'Pack a tuna sandwich for the road trip.'],
    ['Flour', '/ˈflaʊər/', 'n', 'Bột mì', 'B1', 'Mix flour and eggs to bake pancakes.'],
    ['Flavor', '/ˈfleɪvər/', 'n', 'Hương vị', 'B1', 'Vanilla is my favorite ice cream flavor.'],
    ['Breakfast', '/ˈbrekfəst/', 'n', 'Bữa sáng', 'A1', 'Never skip breakfast before an exam.'],
    ['Dinner', '/ˈdɪnər/', 'n', 'Bữa tối', 'A1', 'Our family eats dinner together at seven.'],
    ['Snack', '/snæk/', 'n', 'Đồ ăn vặt', 'A2', 'Keep a light snack in your backpack.'],
    ['Seafood', '/ˈsiːfuːd/', 'n', 'Hải sản', 'A2', 'The coastal town is famous for seafood.'],
    ['Dessert', '/dɪˈzɜːrt/', 'n', 'Tráng miệng', 'A2', 'Fruit tart was served as dessert.'],
  ],

  body_health: [
    ['Head', '/hed/', 'n', 'Cái đầu', 'A1', 'Wear a helmet to protect your head.'],
    ['Face', '/feɪs/', 'n', 'Khuôn mặt', 'A1', 'A big smile lit up her face.'],
    ['Eye', '/aɪ/', 'n', 'Đôi mắt', 'A1', 'Close your eyes and make a wish.'],
    ['Ear', '/ɪər/', 'n', 'Cái tai', 'A1', 'Whisper the secret into my ear.'],
    ['Nose', '/nəʊz/', 'n', 'Cái mũi', 'A1', 'The puppy sniffed the grass with its nose.'],
    ['Mouth', '/maʊθ/', 'n', 'Cái miệng', 'A1', 'Cover your mouth when you cough.'],
    ['Tooth', '/tuːθ/', 'n', 'Cái răng', 'A1', 'Brush every tooth gently before bed.'],
    ['Tongue', '/tʌŋ/', 'n', 'Cái lưỡi', 'B1', 'Hot soup can burn your tongue.'],
    ['Lip', '/lɪp/', 'n', 'Đôi môi', 'B1', 'Use lip balm during dry winter weather.'],
    ['Hair', '/heər/', 'n', 'Mái tóc', 'A1', 'Wind blew her long hair across her shoulder.'],
    ['Neck', '/nek/', 'n', 'Cái cổ', 'A2', 'Wrap a warm scarf around your neck.'],
    ['Shoulder', '/ˈʃəʊldər/', 'n', 'Bờ vai', 'A2', 'He carried a heavy bag on one shoulder.'],
    ['Arm', '/ɑːrm/', 'n', 'Cánh tay', 'A1', 'Lift your arm if you know the answer.'],
    ['Hand', '/hænd/', 'n', 'Bàn tay', 'A1', 'Wash both hands with soap before eating.'],
    ['Finger', '/ˈfɪŋɡər/', 'n', 'Ngón tay', 'A1', 'She wore a wedding ring on her finger.'],
    ['Leg', '/leɡ/', 'n', 'Cái chân', 'A1', 'Running daily makes your leg muscles strong.'],
    ['Foot', '/fʊt/', 'n', 'Bàn chân', 'A1', 'My right foot hurts in tight shoes.'],
    ['Knee', '/niː/', 'n', 'Đầu gối', 'A2', 'He scraped his knee playing basketball.'],
    ['Heart', '/hɑːrt/', 'n', 'Trái tim', 'A1', 'Exercise keeps your heart healthy and strong.'],
    ['Blood', '/blʌd/', 'n', 'Máu', 'A2', 'Doctors checked his blood pressure today.'],
    ['Bone', '/bəʊn/', 'n', 'Xương', 'A2', 'Milk provides calcium for growing bones.'],
    ['Skin', '/skɪn/', 'n', 'Làn da', 'A2', 'Wear sunscreen to protect your skin.'],
    ['Brain', '/breɪn/', 'n', 'Bộ não', 'A2', 'Word games give your brain a great workout.'],
    ['Stomach', '/ˈstʌmək/', 'n', 'Dạ dày', 'A2', 'Eating too fast can upset your stomach.'],
    ['Back', '/bæk/', 'n', 'Lưng', 'A1', 'Sit straight to avoid hurting your back.'],
    ['Chest', '/tʃest/', 'n', 'Ngực', 'B1', 'Take a deep breath into your chest.'],
    ['Voice', '/vɔɪs/', 'n', 'Giọng nói', 'A2', 'I recognized her cheerful voice immediately.'],
    ['Breath', '/breθ/', 'n', 'Hơi thở', 'B1', 'Catch your breath after climbing the stairs.'],
    ['Sleep', '/sliːp/', 'n', 'Giấc ngủ', 'A1', 'Eight hours of sleep helps memory.'],
    ['Dream', '/driːm/', 'n', 'Giấc mơ', 'A2', 'I had a strange dream about flying.'],
    ['Health', '/helθ/', 'n', 'Sức khỏe', 'A2', 'Good health is more valuable than gold.'],
    ['Medicine', '/ˈmedsn/', 'n', 'Thuốc men', 'A2', 'Take this medicine twice after meals.'],
    ['Pain', '/peɪn/', 'n', 'Cơn đau', 'A2', 'Rest helped reduce the pain in his ankle.'],
    ['Fever', '/ˈfiːvər/', 'n', 'Cơn sốt', 'B1', 'Drink plenty of fluids when you have a fever.'],
    ['Cough', '/kɒf/', 'n', 'Cơn ho', 'B1', 'Cold air triggered a dry cough.'],
    ['Muscle', '/ˈmʌsl/', 'n', 'Cơ bắp', 'B1', 'Stretch every muscle before sprinting.'],
    ['Sweat', '/swet/', 'n', 'Mồ hôi', 'B1', 'Drops of sweat ran down his forehead.'],
    ['Tear', '/tɪər/', 'n', 'Nước mắt', 'B1', 'She wiped away a tear of joy.'],
    ['Smile', '/smaɪl/', 'n', 'Nụ cười', 'A1', 'A warm smile makes strangers feel welcome.'],
    ['Energy', '/ˈenərdʒi/', 'n', 'Năng lượng', 'A2', 'Healthy snacks give you steady energy.'],
    ['Diet', '/ˈdaɪət/', 'n', 'Chế độ ăn', 'B1', 'A balanced diet includes fresh vegetables.'],
    ['Disease', '/dɪˈziːz/', 'n', 'Bệnh tật', 'B1', 'Clean water prevents many serious diseases.'],
    ['Virus', '/ˈvaɪrəs/', 'n', 'Vi-rút', 'B1', 'Wash your hands to avoid catching a virus.'],
    ['Strength', '/streŋθ/', 'n', 'Sức mạnh', 'B1', 'Lifting weights builds upper body strength.'],
    ['Weight', '/weɪt/', 'n', 'Cân nặng', 'A2', 'Check the luggage weight before flying.'],
    ['Height', '/haɪt/', 'n', 'Chiều cao', 'A2', 'Children grow rapidly in height every year.'],
    ['Nail', '/neɪl/', 'n', 'Móng tay', 'B1', 'Trim your nails neatly every week.'],
    ['Throat', '/θrəʊt/', 'n', 'Cổ họng', 'B1', 'Warm water felt soothing on my throat.'],
    ['Pulse', '/pʌls/', 'n', 'Nhịp mạch', 'B1', 'The nurse measured my pulse at my wrist.'],
    ['Cure', '/kjʊər/', 'n', 'Cách chữa trị', 'B1', 'Scientists search for a new cure every year.'],
    ['Wound', '/wuːnd/', 'n', 'Vết thương', 'B1', 'Clean the wound before putting on a bandage.'],
    ['Rest', '/rest/', 'n', 'Sự nghỉ ngơi', 'A1', 'Take a short rest after studying hard.'],
  ],

  home_objects: [
    ['House', '/haʊs/', 'n', 'Ngôi nhà', 'A1', 'They painted the front of their house white.'],
    ['Room', '/ruːm/', 'n', 'Căn phòng', 'A1', 'Sunlight filled the living room all morning.'],
    ['Door', '/dɔːr/', 'n', 'Cánh cửa', 'A1', 'Please knock before opening the door.'],
    ['Window', '/ˈwɪndəʊ/', 'n', 'Cửa sổ', 'A1', 'Look through the window at the garden.'],
    ['Floor', '/flɔːr/', 'n', 'Sàn nhà', 'A1', 'Sweep the wooden floor after dinner.'],
    ['Wall', '/wɔːl/', 'n', 'Bức tường', 'A1', 'Hang the family photo on the wall.'],
    ['Roof', '/ruːf/', 'n', 'Mái nhà', 'A2', 'Rain tapped loudly on the metal roof.'],
    ['Kitchen', '/ˈkɪtʃɪn/', 'n', 'Nhà bếp', 'A1', 'Dinner is simmering in the kitchen.'],
    ['Bed', '/bed/', 'n', 'Cái giường', 'A1', 'Make your bed right after waking up.'],
    ['Chair', '/tʃeər/', 'n', 'Cái ghế', 'A1', 'Pull up a chair and join our game.'],
    ['Table', '/ˈteɪbl/', 'n', 'Cái bàn', 'A1', 'Place the cards flat on the table.'],
    ['Sofa', '/ˈsəʊfə/', 'n', 'Ghế sô-pha', 'A1', 'Three friends sat on the soft sofa.'],
    ['Lamp', '/læmp/', 'n', 'Đèn bàn', 'A2', 'Turn on the reading lamp at night.'],
    ['Mirror', '/ˈmɪrər/', 'n', 'Cái gương', 'A2', 'Check your tie in the hallway mirror.'],
    ['Clock', '/klɒk/', 'n', 'Đồng hồ treo tường', 'A1', 'The wall clock chimed twelve times.'],
    ['Watch', '/wɒtʃ/', 'n', 'Đồng hồ đeo tay', 'A1', 'My watch shows the exact local time.'],
    ['Key', '/kiː/', 'n', 'Chìa khóa', 'A1', 'Keep your house key in a safe pocket.'],
    ['Lock', '/lɒk/', 'n', 'Ổ khóa', 'A2', 'Click the lock shut before leaving home.'],
    ['Bag', '/bæɡ/', 'n', 'Cái túi', 'A1', 'Pack your clothes into a travel bag.'],
    ['Box', '/bɒks/', 'n', 'Cái hộp', 'A1', 'Old letters are kept inside a wooden box.'],
    ['Bottle', '/ˈbɒtl/', 'n', 'Cái chai', 'A1', 'Bring a reusable water bottle to class.'],
    ['Cup', '/kʌp/', 'n', 'Cái cốc', 'A1', 'Enjoy a warm cup of cocoa tonight.'],
    ['Glass', '/ɡlɑːs/', 'n', 'Cái ly thủy tinh', 'A1', 'Be careful not to drop that glass.'],
    ['Plate', '/pleɪt/', 'n', 'Cái đĩa', 'A1', 'Serve the pancakes on a clean plate.'],
    ['Bowl', '/bəʊl/', 'n', 'Cái bát', 'A1', 'Put fresh fruit in the glass bowl.'],
    ['Spoon', '/spuːn/', 'n', 'Cái thìa', 'A1', 'Stir the soup with a wooden spoon.'],
    ['Fork', '/fɔːrk/', 'n', 'Cái nĩa', 'A2', 'Use a fork and knife to eat steak.'],
    ['Knife', '/naɪf/', 'n', 'Con dao', 'A2', 'Keep the sharp kitchen knife in its rack.'],
    ['Pot', '/pɒt/', 'n', 'Cái nồi', 'A2', 'Boil water in a large stainless pot.'],
    ['Pan', '/pæn/', 'n', 'Cái chảo', 'A2', 'Flip the omelet gently in the pan.'],
    ['Shirt', '/ʃɜːrt/', 'n', 'Áo sơ mi', 'A1', 'Iron your white shirt before the meeting.'],
    ['Coat', '/kəʊt/', 'n', 'Áo khoác', 'A1', 'Put on a thick coat in chilly weather.'],
    ['Hat', '/hæt/', 'n', 'Cái mũ', 'A1', 'A straw hat shades you from sunlight.'],
    ['Shoe', '/ʃuː/', 'n', 'Chiếc giày', 'A1', 'Tie each shoe tightly before jogging.'],
    ['Dress', '/dres/', 'n', 'Cái váy', 'A1', 'She chose a blue dress for the party.'],
    ['Pocket', '/ˈpɒkɪt/', 'n', 'Túi áo quần', 'A2', 'I always keep coins in my front pocket.'],
    ['Ring', '/rɪŋ/', 'n', 'Chiếc nhẫn', 'A2', 'A golden ring sparkled under the light.'],
    ['Glasses', '/ˈɡlɑːsɪz/', 'n', 'Cặp kính mắt', 'A1', 'He needs glasses to read small text.'],
    ['Umbrella', '/ʌmˈbrelə/', 'n', 'Cái ô dù', 'A1', 'Carry an umbrella when the sky looks gray.'],
    ['Pillow', '/ˈpɪləʊ/', 'n', 'Cái gối', 'A2', 'A soft pillow helps you sleep comfortably.'],
    ['Blanket', '/ˈblæŋkɪt/', 'n', 'Cái chăn', 'A2', 'Pull the warm blanket up on cold nights.'],
    ['Towel', '/ˈtaʊəl/', 'n', 'Cái khăn', 'A2', 'Dry your face with a clean towel.'],
    ['Soap', '/səʊp/', 'n', 'Xà phòng', 'A2', 'Lavender soap smells fresh and gentle.'],
    ['Brush', '/brʌʃ/', 'n', 'Bàn chải', 'A2', 'Use a soft brush to clean your shoes.'],
    ['Candle', '/ˈkændl/', 'n', 'Ngọn nến', 'B1', 'Light a scented candle on the dinner table.'],
    ['Bell', '/bel/', 'n', 'Cái chuông', 'A2', 'Ring the front bell when you arrive.'],
    ['Rope', '/rəʊp/', 'n', 'Sợi dây thừng', 'B1', 'Tie the boat tightly with a strong rope.'],
    ['Wheel', '/wiːl/', 'n', 'Bánh xe', 'A2', 'Check every tire wheel before a long drive.'],
    ['Tool', '/tuːl/', 'n', 'Dụng cụ', 'A2', 'A hammer is a basic household tool.'],
    ['Needle', '/ˈniːdl/', 'n', 'Cây kim', 'B1', 'Thread the needle carefully to sew a button.'],
    ['Hammer', '/ˈhæmər/', 'n', 'Cái búa', 'B1', 'Tap the picture hook with a hammer.'],
    ['Stair', '/steər/', 'n', 'Bậc thang', 'A2', 'Hold the rail when walking down stairs.'],
    ['Curtain', '/ˈkɜːrtn/', 'n', 'Rèm cửa', 'B1', 'Close the curtain to block morning glare.'],
    ['Shelf', '/ʃelf/', 'n', 'Kệ sách', 'A2', 'Arrange your favorite novels on the top shelf.'],
    ['Basket', '/ˈbɑːskɪt/', 'n', 'Cái giỏ', 'A2', 'Carry groceries home in a woven basket.'],
  ],

  places_travel: [
    ['City', '/ˈsɪti/', 'n', 'Thành phố', 'A1', 'Public buses connect every part of the city.'],
    ['Town', '/taʊn/', 'n', 'Thị trấn', 'A1', 'A quiet town sits beside the old railway.'],
    ['Village', '/ˈvɪlɪdʒ/', 'n', 'Ngôi làng', 'A2', 'Neighbors know everyone in our small village.'],
    ['Street', '/striːt/', 'n', 'Con phố', 'A1', 'Lanterns glow along the walking street.'],
    ['Road', '/rəʊd/', 'n', 'Con đường', 'A1', 'Follow the main road straight to the coast.'],
    ['Bridge', '/brɪdʒ/', 'n', 'Cây cầu', 'A2', 'The red bridge crosses a wide river.'],
    ['Park', '/pɑːrk/', 'n', 'Công viên', 'A1', 'Families walk dogs in the park at dusk.'],
    ['Garden', '/ˈɡɑːrdn/', 'n', 'Khu vườn', 'A1', 'Fresh herbs grow in our backyard garden.'],
    ['Market', '/ˈmɑːrkɪt/', 'n', 'Khu chợ', 'A1', 'Buy fresh fruit at the morning market.'],
    ['Shop', '/ʃɒp/', 'n', 'Cửa hàng', 'A1', 'That corner shop sells handmade postcards.'],
    ['Restaurant', '/ˈrestrɒnt/', 'n', 'Nhà hàng', 'A1', 'Book a table at the seafood restaurant.'],
    ['Cafe', '/ˈkæfeɪ/', 'n', 'Quán cà phê', 'A1', 'Let us meet at a quiet cafe downtown.'],
    ['Hotel', '/həʊˈtel/', 'n', 'Khách sạn', 'A1', 'Our hotel overlooks the harbor lights.'],
    ['Hospital', '/ˈhɒspɪtl/', 'n', 'Bệnh viện', 'A1', 'Doctors work round the clock at the hospital.'],
    ['School', '/skuːl/', 'n', 'Trường học', 'A1', 'Students ride bicycles to school together.'],
    ['Library', '/ˈlaɪbrəri/', 'n', 'Thư viện', 'A1', 'Keep your voice low inside the library.'],
    ['Museum', '/mjuːˈziːəm/', 'n', 'Bảo tàng', 'A1', 'Ancient pottery is displayed at the museum.'],
    ['Theater', '/ˈθɪətər/', 'n', 'Nhà hát', 'A2', 'Audience members clapped inside the theater.'],
    ['Cinema', '/ˈsɪnəmə/', 'n', 'Rạp chiếu phim', 'A1', 'We watched a comedy at the cinema.'],
    ['Station', '/ˈsteɪʃn/', 'n', 'Nhà ga', 'A1', 'Arrive at the train station ten minutes early.'],
    ['Airport', '/ˈeərpɔːrt/', 'n', 'Sân bay', 'A1', 'Show your passport at the airport gate.'],
    ['Port', '/pɔːrt/', 'n', 'Bến cảng', 'B1', 'Cargo ships unload containers at the port.'],
    ['Bank', '/bæŋk/', 'n', 'Ngân hàng', 'A1', 'Exchange foreign currency at the bank.'],
    ['Church', '/tʃɜːrtʃ/', 'n', 'Nhà thờ', 'A2', 'Bells rang from the old stone church.'],
    ['Temple', '/ˈtempl/', 'n', 'Ngôi đền', 'B1', 'Tourists visited the peaceful hilltop temple.'],
    ['Castle', '/ˈkɑːsl/', 'n', 'Lâu đài', 'A2', 'A medieval castle guards the rocky cliff.'],
    ['Palace', '/ˈpæləs/', 'n', 'Cung điện', 'B1', 'The royal palace opens its gardens in spring.'],
    ['Tower', '/ˈtaʊər/', 'n', 'Tòa tháp', 'A2', 'Climb the clock tower for a city view.'],
    ['Farm', '/fɑːrm/', 'n', 'Nông trại', 'A1', 'Strawberries are picked fresh on the farm.'],
    ['Factory', '/ˈfæktri/', 'n', 'Nhà máy', 'A2', 'This factory builds electric bicycles.'],
    ['Car', '/kɑːr/', 'n', 'Ô tô', 'A1', 'Park the car near the main entrance.'],
    ['Bus', '/bʌs/', 'n', 'Xe buýt', 'A1', 'Take the morning bus to avoid traffic.'],
    ['Train', '/treɪn/', 'n', 'Tàu hỏa', 'A1', 'The express train arrives on platform four.'],
    ['Plane', '/pleɪn/', 'n', 'Máy bay', 'A1', 'Our plane landed smoothly through the clouds.'],
    ['Boat', '/bəʊt/', 'n', 'Con thuyền', 'A1', 'Row the wooden boat gently across the bay.'],
    ['Ship', '/ʃɪp/', 'n', 'Con tàu lớn', 'A2', 'A cruise ship sailed into the harbor.'],
    ['Bicycle', '/ˈbaɪsɪkl/', 'n', 'Xe đạp', 'A1', 'Riding a bicycle keeps you fit and green.'],
    ['Ticket', '/ˈtɪkɪt/', 'n', 'Tấm vé', 'A1', 'Hold onto your train ticket until exit.'],
    ['Passport', '/ˈpɑːspɔːrt/', 'n', 'Hộ chiếu', 'A2', 'Check your passport date before booking flights.'],
    ['Map', '/mæp/', 'n', 'Bản đồ', 'A1', 'Trace our hiking trail on the paper map.'],
    ['Compass', '/ˈkʌmpəs/', 'n', 'La bàn', 'B1', 'A compass always points toward magnetic north.'],
    ['Suitcase', '/ˈsuːtkeɪs/', 'n', 'Va-li', 'A2', 'Roll your suitcase to the check-in counter.'],
    ['Journey', '/ˈdʒɜːrni/', 'n', 'Chuyến hành trình', 'A2', 'Every long journey starts with a first step.'],
    ['Border', '/ˈbɔːrdər/', 'n', 'Biên giới', 'B1', 'Show travel papers when crossing the border.'],
    ['Country', '/ˈkʌntri/', 'n', 'Đất nước', 'A1', 'Japan is a fascinating country to visit.'],
    ['Capital', '/ˈkæpɪtl/', 'n', 'Thủ đô', 'A2', 'Hanoi is the historic capital of Vietnam.'],
    ['Prison', '/ˈprɪzn/', 'n', 'Nhà tù', 'B1', 'The famous island prison is now a museum.'],
    ['Stadium', '/ˈsteɪdiəm/', 'n', 'Sân vận động', 'A2', 'Fifty thousand fans cheered inside the stadium.'],
    ['Harbor', '/ˈhɑːrbər/', 'n', 'Bến tàu', 'B1', 'Fishing boats returned safely to the harbor.'],
    ['Subway', '/ˈsʌbweɪ/', 'n', 'Tàu điện ngầm', 'A2', 'The subway is the fastest way across town.'],
    ['Traffic', '/ˈtræfɪk/', 'n', 'Giao thông', 'A2', 'Morning traffic moves slowly on the highway.'],
    ['Corner', '/ˈkɔːrnər/', 'n', 'Góc phố', 'A2', 'Turn left at the bakery corner.'],
    ['Square', '/skweər/', 'n', 'Quảng trường', 'A2', 'Musicians perform in the central square.'],
    ['Caveau', '/ˈkæmp/', 'n', 'Khu cắm trại', 'A2', 'Set up your tent before nightfall at camp.'],
  ].map((row) => (row[0] === 'Caveau' ? ['Camp', '/kæmp/', 'n', 'Khu cắm trại', 'A2', 'Set up your tent before nightfall at camp.'] : row)),

  people_jobs: [
    ['Man', '/mæn/', 'n', 'Người đàn ông', 'A1', 'The polite man held the elevator door.'],
    ['Woman', '/ˈwʊmən/', 'n', 'Người phụ nữ', 'A1', 'A talented woman led the design team.'],
    ['Child', '/tʃaɪld/', 'n', 'Đứa trẻ', 'A1', 'Every child loves hearing bedtime stories.'],
    ['Baby', '/ˈbeɪbi/', 'n', 'Em bé', 'A1', 'The sleeping baby smiled softly.'],
    ['Friend', '/frend/', 'n', 'Người bạn', 'A1', 'A true friend listens when things get tough.'],
    ['Family', '/ˈfæməli/', 'n', 'Gia đình', 'A1', 'Family gatherings happen every New Year.'],
    ['Mother', '/ˈmʌðər/', 'n', 'Người mẹ', 'A1', 'My mother taught me how to cook pho.'],
    ['Father', '/ˈfɑːðər/', 'n', 'Người cha', 'A1', 'Her father fixes broken bikes on Sundays.'],
    ['Brother', '/ˈbrʌðər/', 'n', 'Anh em trai', 'A1', 'My younger brother plays guitar well.'],
    ['Sister', '/ˈsɪstər/', 'n', 'Chị em gái', 'A1', 'Her older sister studies architecture abroad.'],
    ['Neighbor', '/ˈneɪbər/', 'n', 'Hàng xóm', 'A2', 'Our kind neighbor watered the plants for us.'],
    ['Guest', '/ɡest/', 'n', 'Vị khách', 'A2', 'Welcome every guest with warm tea.'],
    ['Teacher', '/ˈtiːtʃər/', 'n', 'Giáo viên', 'A1', 'Our English teacher uses fun board games.'],
    ['Student', '/ˈstjuːdnt/', 'n', 'Học sinh', 'A1', 'Every student practiced speaking new words.'],
    ['Doctor', '/ˈdɒktər/', 'n', 'Bác sĩ', 'A1', 'The doctor explained the test results clearly.'],
    ['Nurse', '/nɜːrs/', 'n', 'Y tá', 'A1', 'A caring nurse checked on the patient.'],
    ['Police', '/pəˈliːs/', 'n', 'Cảnh sát', 'A1', 'Traffic police guided cars safely ahead.'],
    ['Chef', '/ʃef/', 'n', 'Đầu bếp', 'A2', 'The head chef decorated each dish neatly.'],
    ['Waiter', '/ˈweɪtər/', 'n', 'Người phục vụ', 'A1', 'The waiter brought menus to our table.'],
    ['Driver', '/ˈdraɪvər/', 'n', 'Tài xế', 'A1', 'Our bus driver knew every shortcut.'],
    ['Pilot', '/ˈpaɪlət/', 'n', 'Phi công', 'A2', 'The pilot announced clear skies ahead.'],
    ['Farmer', '/ˈfɑːrmər/', 'n', 'Nông dân', 'A1', 'A local farmer harvests organic vegetables.'],
    ['Worker', '/ˈwɜːrkər/', 'n', 'Công nhân', 'A1', 'Every worker wears safety gear on site.'],
    ['Artist', '/ˈɑːrtɪst/', 'n', 'Nghệ sĩ', 'A2', 'The street artist painted a vivid portrait.'],
    ['Singer', '/ˈsɪŋər/', 'n', 'Ca sĩ', 'A1', 'The pop singer performed under bright lights.'],
    ['Actor', '/ˈæktər/', 'n', 'Diễn viên', 'A1', 'The lead actor practiced lines for hours.'],
    ['Writer', '/ˈraɪtər/', 'n', 'Nhà văn', 'A2', 'A mystery writer plans clues carefully.'],
    ['Lawyer', '/ˈlɔːjər/', 'n', 'Luật sư', 'B1', 'The lawyer reviewed the contract line by line.'],
    ['Judge', '/dʒʌdʒ/', 'n', 'Thẩm phán', 'B1', 'The judge asked both sides to stay calm.'],
    ['King', '/kɪŋ/', 'n', 'Nhà vua', 'A2', 'The wise king listened to his citizens.'],
    ['Queen', '/kwiːn/', 'n', 'Nữ hoàng', 'A2', 'The queen waved from the balcony.'],
    ['Prince', '/prɪns/', 'n', 'Hoàng tử', 'B1', 'The young prince traveled in disguise.'],
    ['Soldier', '/ˈsəʊldʒər/', 'n', 'Người lính', 'B1', 'A brave soldier stood guard at the gate.'],
    ['Captain', '/ˈkæptɪn/', 'n', 'Thuyền trưởng', 'B1', 'The captain steered through stormy waves.'],
    ['Leader', '/ˈliːdər/', 'n', 'Người lãnh đạo', 'A2', 'A good leader encourages every teammate.'],
    ['Boss', '/bɒs/', 'n', 'Ông chủ', 'A2', 'Ask the boss before changing the schedule.'],
    ['Customer', '/ˈkʌstəmər/', 'n', 'Khách hàng', 'A2', 'Every customer appreciates fast service.'],
    ['Tourist', '/ˈtʊərɪst/', 'n', 'Du khách', 'A2', 'A tourist asked for directions to the bay.'],
    ['Team', '/tiːm/', 'n', 'Đội nhóm', 'A1', 'Our team solved the puzzle in record time.'],
    ['Crowd', '/kraʊd/', 'n', 'Đám đông', 'B1', 'A cheerful crowd gathered near the stage.'],
    ['Hero', '/ˈhɪərəʊ/', 'n', 'Anh hùng', 'A2', 'The firefighter became a neighborhood hero.'],
    ['Spy', '/spaɪ/', 'n', 'Điệp viên', 'B1', 'A clever spy sends coded clues to allies.'],
    ['Thief', '/θiːf/', 'n', 'Tên trộm', 'B1', 'Security cameras caught the sneaky thief.'],
    ['Angel', '/ˈeɪndʒl/', 'n', 'Thiên thần', 'B1', 'She looked like a helpful angel that day.'],
    ['Ghost', '/ɡəʊst/', 'n', 'Con ma', 'B1', 'They told spooky ghost stories around camp.'],
    ['Giant', '/ˈdʒaɪənt/', 'n', 'Người khổng lồ', 'B1', 'The friendly giant helped cross the river.'],
    ['Engineer', '/ˌendʒɪˈnɪər/', 'n', 'Kỹ sư', 'A2', 'An engineer tested the new bridge cable.'],
    ['Scientist', '/ˈsaɪəntɪst/', 'n', 'Nhà khoa học', 'A2', 'The scientist checked samples under a lens.'],
    ['Player', '/ˈpleɪər/', 'n', 'Người chơi', 'A1', 'Each player takes turns picking cards.'],
    ['Partner', '/ˈpɑːrtnər/', 'n', 'Cộng sự', 'B1', 'Work with your partner to decode the clue.'],
    ['Stranger', '/ˈstreɪndʒər/', 'n', 'Người lạ', 'B1', 'A helpful stranger returned my lost wallet.'],
    ['Citizen', '/ˈsɪtɪzn/', 'n', 'Công dân', 'B1', 'Every citizen can vote in the election.'],
    ['Guard', '/ɡɑːrd/', 'n', 'Bảo vệ', 'B1', 'The night guard patrolled the museum hall.'],
    ['Enemy', '/ˈenəmi/', 'n', 'Kẻ thù', 'B1', 'Turning an enemy into an ally takes trust.'],
    ['Couple', '/ˈkʌpl/', 'n', 'Cặp đôi', 'A2', 'A happy couple strolled along the river.'],
  ],

  school_work: [
    ['Book', '/bʊk/', 'n', 'Cuốn sách', 'A1', 'Read one chapter of an English book daily.'],
    ['Page', '/peɪdʒ/', 'n', 'Trang giấy', 'A1', 'Turn to page twelve for the exercise.'],
    ['Paper', '/ˈpeɪpər/', 'n', 'Tờ giấy', 'A1', 'Write your clue clearly on white paper.'],
    ['Pen', '/pen/', 'n', 'Cây bút mực', 'A1', 'May I borrow a blue pen for a moment?'],
    ['Pencil', '/ˈpensl/', 'n', 'Bút chì', 'A1', 'Sketch the map lightly with a pencil.'],
    ['Desk', '/desk/', 'n', 'Bàn học', 'A1', 'Keep your study desk neat and bright.'],
    ['Class', '/klɑːs/', 'n', 'Lớp học', 'A1', 'Our afternoon class starts at two.'],
    ['Lesson', '/ˈlesn/', 'n', 'Bài học', 'A1', 'Today we learned ten useful idioms in lesson one.'],
    ['Test', '/test/', 'n', 'Bài kiểm tra', 'A1', 'Review your notes before Friday test.'],
    ['Exam', '/ɪɡˈzæm/', 'n', 'Kỳ thi', 'A2', 'She felt confident after the final exam.'],
    ['Word', '/wɜːrd/', 'n', 'Từ vựng', 'A1', 'Guess the secret word from the clue.'],
    ['Letter', '/ˈletər/', 'n', 'Bức thư', 'A1', 'He sent a handwritten letter by post.'],
    ['Story', '/ˈstɔːri/', 'n', 'Câu chuyện', 'A1', 'Tell us a funny story from your trip.'],
    ['Language', '/ˈlæŋɡwɪdʒ/', 'n', 'Ngôn ngữ', 'A2', 'Playing word games makes learning a language fun.'],
    ['Science', '/ˈsaɪəns/', 'n', 'Khoa học', 'A2', 'Science explains how rainbows form.'],
    ['History', '/ˈhɪstəri/', 'n', 'Lịch sử', 'A2', 'Old coins teach us about local history.'],
    ['Math', '/mæθ/', 'n', 'Toán học', 'A1', 'Quick math helps you count board points.'],
    ['Art', '/ɑːrt/', 'n', 'Nghệ thuật', 'A1', 'The gallery displays modern street art.'],
    ['Music', '/ˈmjuːzɪk/', 'n', 'Âm nhạc', 'A1', 'Soft jazz music played in the lobby.'],
    ['Computer', '/kəmˈpjuːtər/', 'n', 'Máy tính', 'A1', 'Restart the computer after installing updates.'],
    ['Screen', '/skriːn/', 'n', 'Màn hình', 'A2', 'Do not tap the phone screen too hard.'],
    ['Keyboard', '/ˈkiːbɔːrd/', 'n', 'Bàn phím', 'A2', 'Type the clue fast on your keyboard.'],
    ['Phone', '/fəʊn/', 'n', 'Điện thoại', 'A1', 'Play this board game right on your phone.'],
    ['Camera', '/ˈkæmrə/', 'n', 'Máy ảnh', 'A1', 'Bring a camera for mountain sunrise photos.'],
    ['Radio', '/ˈreɪdiəʊ/', 'n', 'Đài phát thanh', 'A2', 'Listen to English news on the radio.'],
    ['Message', '/ˈmesɪdʒ/', 'n', 'Tin nhắn', 'A2', 'Send a quick message to your teammates.'],
    ['Email', '/ˈiːmeɪl/', 'n', 'Thư điện tử', 'A1', 'Check your email for the meeting link.'],
    ['Internet', '/ˈɪntərnet/', 'n', 'Mạng Internet', 'A1', 'Fast internet connects friends worldwide.'],
    ['Code', '/kəʊd/', 'n', 'Mật mã', 'B1', 'Crack the secret code before time runs out.'],
    ['Signal', '/ˈsɪɡnəl/', 'n', 'Tín hiệu', 'B1', 'The lighthouse flashed a bright signal.'],
    ['Office', '/ˈɒfɪs/', 'n', 'Văn phòng', 'A1', 'Our design office is on the fifth floor.'],
    ['Job', '/dʒɒb/', 'n', 'Công việc', 'A1', 'Great teamwork made the job much easier.'],
    ['Meeting', '/ˈmiːtɪŋ/', 'n', 'Cuộc họp', 'A2', 'Keep the morning meeting short and clear.'],
    ['Plan', '/plæn/', 'n', 'Kế hoạch', 'A2', 'A backup plan saves time when things change.'],
    ['Project', '/ˈprɒdʒekt/', 'n', 'Dự án', 'A2', 'We finished our school project ahead of schedule.'],
    ['Report', '/rɪˈpɔːrt/', 'n', 'Báo cáo', 'A2', 'Write a short report after the experiment.'],
    ['Money', '/ˈmʌni/', 'n', 'Tiền bạc', 'A1', 'Save money for your summer trip.'],
    ['Coin', '/kɔɪn/', 'n', 'Đồng xu', 'A2', 'Flip a coin to see who starts.'],
    ['Card', '/kɑːrd/', 'n', 'Thẻ bài', 'A1', 'Pick a card from the five-by-five grid.'],
    ['Price', '/praɪs/', 'n', 'Giá cả', 'A2', 'Compare the ticket price before buying.'],
    ['Skill', '/skɪl/', 'n', 'Kỹ năng', 'A2', 'Listening is an essential communication skill.'],
    ['Rule', '/ruːl/', 'n', 'Luật lệ', 'A2', 'Follow one simple rule per turn.'],
    ['Question', '/ˈkwestʃən/', 'n', 'Câu hỏi', 'A1', 'Ask a clear question if anything feels unclear.'],
    ['Answer', '/ˈɑːnsər/', 'n', 'Câu trả lời', 'A1', 'Discuss together before locking your answer.'],
    ['Note', '/nəʊt/', 'n', 'Ghi chú', 'A2', 'Write a brief note to remember new idioms.'],
    ['Dictionary', '/ˈdɪkʃənəri/', 'n', 'Từ điển', 'A2', 'Look up unknown words in a dictionary.'],
    ['File', '/faɪl/', 'n', 'Hồ sơ', 'B1', 'Open the secret file marked top priority.'],
    ['Stamp', '/stæmp/', 'n', 'Con tem', 'B1', 'Stick a stamp on the envelope corner.'],
    ['Printer', '/ˈprɪntər/', 'n', 'Máy in', 'A2', 'Load fresh paper into the office printer.'],
    ['Battery', '/ˈbætəri/', 'n', 'Pin', 'A2', 'Charge your phone battery before traveling.'],
    ['Website', '/ˈwebsaɪt/', 'n', 'Trang web', 'A2', 'Bookmark this website to practice vocabulary.'],
    ['Password', '/ˈpɑːswɜːrd/', 'n', 'Mật khẩu', 'A2', 'Choose a strong password nobody can guess.'],
    ['Degree', '/dɪˈɡriː/', 'n', 'Bằng cấp', 'B1', 'She earned a degree in computer science.'],
    ['Career', '/kəˈrɪər/', 'n', 'Sự nghiệp', 'B1', 'Fluency in English opens career opportunities.'],
    ['Salary', '/ˈsæləri/', 'n', 'Tiền lương', 'B1', 'He saved part of his monthly salary.'],
  ],

  actions_sports: [
    ['Run', '/rʌn/', 'v', 'Chạy', 'A1', 'Run across the finish line as fast as you can.'],
    ['Walk', '/wɔːk/', 'v', 'Đi bộ', 'A1', 'Walk slowly to enjoy the cool breeze.'],
    ['Jump', '/dʒʌmp/', 'v', 'Nhảy lên', 'A1', 'Jump over the puddle without getting wet.'],
    ['Swim', '/swɪm/', 'v', 'Bơi lội', 'A1', 'Learn how to swim safely this summer.'],
    ['Fly', '/flaɪ/', 'v', 'Bay lượn', 'A1', 'Kites fly high when the wind picks up.'],
    ['Climb', '/klaɪm/', 'v', 'Leo trèo', 'A2', 'Climb carefully up the steep wooden ladder.'],
    ['Dance', '/dɑːns/', 'v', 'Nhảy múa', 'A1', 'Everyone got up to dance at the wedding.'],
    ['Sing', '/sɪŋ/', 'v', 'Ca hát', 'A1', 'Friends love to sing karaoke on weekends.'],
    ['Laugh', '/lɑːf/', 'v', 'Cười lớn', 'A1', 'His silly joke made the whole room laugh.'],
    ['Cry', '/kraɪ/', 'v', 'Khóc', 'A1', 'Sad movies sometimes make viewers cry.'],
    ['Think', '/θɪŋk/', 'v', 'Suy nghĩ', 'A1', 'Think carefully before touching a word card.'],
    ['Learn', '/lɜːrn/', 'v', 'Học hỏi', 'A1', 'We learn faster when having fun together.'],
    ['Read', '/riːd/', 'v', 'Đọc', 'A1', 'Read both the word and its meaning twice.'],
    ['Write', '/raɪt/', 'v', 'Viết', 'A1', 'Write one smart clue to link two cards.'],
    ['Speak', '/spiːk/', 'v', 'Nói chuyện', 'A1', 'Speak clearly so your team hears every clue.'],
    ['Listen', '/ˈlɪsn/', 'v', 'Lắng nghe', 'A1', 'Listen to the pronunciation button anytime.'],
    ['Look', '/lʊk/', 'v', 'Nhìn ngắm', 'A1', 'Look closely for hidden links between words.'],
    ['Find', '/faɪnd/', 'v', 'Tìm kiếm', 'A1', 'Find all nine red cards before blue does.'],
    ['Hide', '/haɪd/', 'v', 'Ẩn nấp', 'A2', 'Secret agents hide behind darkened doorways.'],
    ['Catch', '/kætʃ/', 'v', 'Bắt lấy', 'A1', 'Catch the ball with both hands.'],
    ['Throw', '/θrəʊ/', 'v', 'Ném đi', 'A2', 'Throw the paper plane across the yard.'],
    ['Push', '/pʊʃ/', 'v', 'Đẩy', 'A2', 'Push the heavy door open with your shoulder.'],
    ['Pull', '/pʊl/', 'v', 'Kéo', 'A2', 'Pull the rope steady during tug-of-war.'],
    ['Build', '/bɪld/', 'v', 'Xây dựng', 'A2', 'Build trust with clear clues every round.'],
    ['Break', '/breɪk/', 'v', 'Làm vỡ', 'A2', 'Be careful not to break the glass vase.'],
    ['Cut', '/kʌt/', 'v', 'Cắt', 'A1', 'Cut the birthday cake into eight slices.'],
    ['Draw', '/drɔː/', 'v', 'Vẽ tranh', 'A1', 'Draw a quick map on the napkin.'],
    ['Cook', '/kʊk/', 'v', 'Nấu ăn', 'A1', 'Cook pasta for eight minutes until tender.'],
    ['Clean', '/kliːn/', 'v', 'Dọn dẹp', 'A1', 'Clean the table before dealing new cards.'],
    ['Open', '/ˈəʊpən/', 'v', 'Mở ra', 'A1', 'Open the mystery envelope carefully.'],
    ['Close', '/kləʊz/', 'v', 'Đóng lại', 'A1', 'Close the laptop when you finish work.'],
    ['Start', '/stɑːrt/', 'v', 'Bắt đầu', 'A1', 'Press ready to start the next match.'],
    ['Stop', '/stɒp/', 'v', 'Dừng lại', 'A1', 'Stop guessing if you are unsure!'],
    ['Win', '/wɪn/', 'v', 'Chiến thắng', 'A1', 'Cooperate well to win the match together.'],
    ['Lose', '/luːz/', 'v', 'Thất bại', 'A2', 'Never lose hope even when behind by two.'],
    ['Game', '/ɡeɪm/', 'n', 'Trò chơi', 'A1', 'Codenames is a thrilling team word game.'],
    ['Sport', '/spɔːrt/', 'n', 'Thể thao', 'A1', 'Badminton is a popular evening sport here.'],
    ['Ball', '/bɔːl/', 'n', 'Quả bóng', 'A1', 'Kick the soccer ball into the net.'],
    ['Goal', '/ɡəʊl/', 'n', 'Bàn thắng', 'A2', 'She scored the winning goal in extra time.'],
    ['Race', '/reɪs/', 'n', 'Cuộc đua', 'A2', 'The final sprint made the race exciting.'],
    ['Match', '/mætʃ/', 'n', 'Trận đấu', 'A2', 'The championship match drew huge cheers.'],
    ['Swimsuit', '/ˈswɪmsuːt/', 'n', 'Đồ bơi', 'B1', 'Pack a swimsuit for the weekend resort.'],
    ['Chess', '/tʃes/', 'n', 'Cờ vua', 'A2', 'Chess trains patience and deep strategy.'],
    ['Guitar', '/ɡɪˈtɑːr/', 'n', 'Đàn ghi-ta', 'A1', 'Play an acoustic guitar beside the fire.'],
    ['Piano', '/piˈænəʊ/', 'n', 'Đàn dương cầm', 'A1', 'Soft piano notes drifted down the hall.'],
    ['Drum', '/drʌm/', 'n', 'Cái trống', 'A2', 'Follow the steady beat of the bass drum.'],
    ['Movie', '/ˈmuːvi/', 'n', 'Bộ phim', 'A1', 'We picked an action movie for Friday night.'],
    ['Photo', '/ˈfəʊtəʊ/', 'n', 'Bức ảnh', 'A1', 'Snap a group photo after the game.'],
    ['Gift', '/ɡɪft/', 'n', 'Món quà', 'A2', 'Wrap the surprise gift in red ribbon.'],
    ['Party', '/ˈpɑːrti/', 'n', 'Bữa tiệc', 'A1', 'Invite everyone to our housewarming party.'],
    ['Travel', '/ˈtrævl/', 'v', 'Du lịch', 'A1', 'Travel opens your eyes to new cultures.'],
    ['Drive', '/draɪv/', 'v', 'Lái xe', 'A1', 'Drive slowly when rain makes roads slick.'],
    ['Sleepy', '/ˈsliːpi/', 'adj', 'Buồn ngủ', 'A2', 'Have a stretch if you feel sleepy.'],
    ['Fight', '/faɪt/', 'v', 'Chiến đấu', 'A2', 'Knights fight bravely in old legends.'],
    ['Hunt', '/hʌnt/', 'v', 'Săn tìm', 'B1', 'Operatives hunt for hidden words on board.'],
  ],

  abstract_life: [
    ['Time', '/taɪm/', 'n', 'Thời gian', 'A1', 'Keep an eye on the countdown time!'],
    ['Day', '/deɪ/', 'n', 'Ban ngày', 'A1', 'Bright sunshine makes every day cheerful.'],
    ['Night', '/naɪt/', 'n', 'Ban đêm', 'A1', 'City neon lights shine brightest at night.'],
    ['Morning', '/ˈmɔːrnɪŋ/', 'n', 'Buổi sáng', 'A1', 'Drink water first thing in the morning.'],
    ['Future', '/ˈfjuːtʃər/', 'n', 'Tương lai', 'A2', 'Learning English invests in your future.'],
    ['Past', '/pɑːst/', 'n', 'Quá khứ', 'A2', 'Museums preserve stories from the past.'],
    ['Life', '/laɪf/', 'n', 'Cuộc sống', 'A1', 'Little joys make everyday life richer.'],
    ['Love', '/lʌv/', 'n', 'Tình yêu', 'A1', 'Family love gives us quiet strength.'],
    ['Hope', '/həʊp/', 'n', 'Hy vọng', 'A2', 'Keep hope alive until the final card.'],
    ['Peace', '/piːs/', 'n', 'Hòa bình', 'A2', 'White doves symbolize global peace.'],
    ['Luck', '/lʌk/', 'n', 'May mắn', 'A2', 'Good luck with your first spymaster clue!'],
    ['Truth', '/truːθ/', 'n', 'Sự thật', 'B1', 'Detectives search carefully for the truth.'],
    ['Secret', '/ˈsiːkrət/', 'n', 'Bí mật', 'A2', 'Guard the secret map from operatives!'],
    ['Power', '/ˈpaʊər/', 'n', 'Quyền lực', 'A2', 'Knowledge gives you quiet confidence and power.'],
    ['Freedom', '/ˈfriːdəm/', 'n', 'Sự tự do', 'B1', 'Birds soaring high remind us of freedom.'],
    ['Memory', '/ˈmeməri/', 'n', 'Ký ức', 'B1', 'Playing games builds happy memories together.'],
    ['Idea', '/aɪˈdɪə/', 'n', 'Ý tưởng', 'A1', 'That brilliant clue is a winning idea!'],
    ['Mind', '/maɪnd/', 'n', 'Tâm trí', 'A2', 'Keep an open mind when linking clues.'],
    ['Fear', '/fɪər/', 'n', 'Nỗi sợ', 'B1', 'Do not let fear stop you from speaking English.'],
    ['Anger', '/ˈæŋɡər/', 'n', 'Cơn giận', 'B1', 'Take a breath to let go of anger.'],
    ['Joy', '/dʒɔɪ/', 'n', 'Niềm vui', 'B1', 'Winning together brings pure joy.'],
    ['Danger', '/ˈdeɪndʒər/', 'n', 'Nguy hiểm', 'A2', 'The black assassin card means instant danger!'],
    ['Magic', '/ˈmædʒɪk/', 'n', 'Phép thuật', 'B1', 'Stage magic amazed all the children.'],
    ['Shadowy', '/ˈmɪstəri/', 'n', 'Điều bí ẩn', 'B1', 'Every spy mission starts with a mystery.'],
    ['Chance', '/tʃɑːns/', 'n', 'Cơ hội', 'A2', 'Take one extra bonus chance if confident.'],
    ['Choice', '/tʃɔɪs/', 'n', 'Sự lựa chọn', 'A2', 'Teamwork leads to a smarter choice.'],
    ['Reason', '/ˈriːzn/', 'n', 'Lý do', 'A2', 'Explain your reason before flipping a card.'],
    ['Fact', '/fækt/', 'n', 'Thực tế', 'A2', 'Check every fact twice before judging.'],
    ['Sign', '/saɪn/', 'n', 'Dấu hiệu', 'A2', 'A glowing marker is a clear team sign.'],
    ['Light', '/laɪt/', 'n', 'Ánh sáng', 'A1', 'Warm lamp light filled the study desk.'],
    ['Dark', '/dɑːrk/', 'adj', 'Bóng tối', 'A1', 'Flashlights guide travelers through dark caves.'],
    ['Hot', '/hɒt/', 'adj', 'Nóng bức', 'A1', 'Drink iced tea on hot afternoons.'],
    ['Cold', '/kəʊld/', 'adj', 'Lạnh lẽo', 'A1', 'Winter mornings feel crisp and cold.'],
    ['Fast', '/fɑːst/', 'adj', 'Nhanh chóng', 'A1', 'Think fast before the timer runs out.'],
    ['Slow', '/sləʊ/', 'adj', 'Chậm rãi', 'A1', 'Take a slow breath when deciding.'],
    ['Big', '/bɪɡ/', 'adj', 'To lớn', 'A1', 'One big clue can clear four cards!'],
    ['Small', '/smɔːl/', 'adj', 'Nhỏ bé', 'A1', 'Notice every small hint your captain gives.'],
    ['Old', '/əʊld/', 'adj', 'Cũ kỹ', 'A1', 'An old leather book sat on the shelf.'],
    ['New', '/njuː/', 'adj', 'Mới mẻ', 'A1', 'Learn five new words every single match.'],
    ['Good', '/ɡʊd/', 'adj', 'Tốt đẹp', 'A1', 'Good communication wins every team round.'],
    ['Bad', '/bæd/', 'adj', 'Tồi tệ', 'A1', 'Hitting the assassin is a bad surprise.'],
    ['Happy', '/ˈhæpi/', 'adj', 'Hạnh phúc', 'A1', 'Everyone feels happy after a close win.'],
    ['Sad', '/sæd/', 'adj', 'Buồn bã', 'A1', 'A sad violin tune echoed softly.'],
    ['Rich', '/rɪtʃ/', 'adj', 'Giàu có', 'A2', 'This word bank is rich in everyday nouns.'],
    ['Poor', '/pʊər/', 'adj', 'Nghèo khó', 'A2', 'Poor clues confuse even clever teammates.'],
    ['Strong', '/strɒŋ/', 'adj', 'Mạnh mẽ', 'A1', 'A strong connection links sun and summer.'],
    ['Weak', '/wiːk/', 'adj', 'Yếu ớt', 'A2', 'Do not rely on a weak guess near endgame.'],
    ['Clean', '/kliːn/', 'adj', 'Sạch sẽ', 'A1', 'Keep your board layout clean and clear.'],
    ['Sweet', '/swiːt/', 'adj', 'Ngọt ngào', 'A1', 'Ripe mangoes have a sweet tropical taste.'],
    ['Red', '/red/', 'adj', 'Màu đỏ', 'A1', 'Team Red starts with nine hidden cards.'],
    ['Blue', '/bluː/', 'adj', 'Màu xanh dương', 'A1', 'Team Blue wears crisp navy trench coats.'],
    ['Green', '/ɡriːn/', 'adj', 'Màu xanh lá', 'A1', 'Fresh green leaves cover the spring park.'],
    ['Yellow', '/ˈjeləʊ/', 'adj', 'Màu vàng', 'A1', 'Yellow taxis line up outside the station.'],
    ['Black', '/blæk/', 'adj', 'Màu đen', 'A1', 'Avoid the black card at all costs!'],
    ['White', '/waɪt/', 'adj', 'Màu trắng', 'A1', 'White snow blanketed the quiet village.'],
  ].map((row) => (row[0] === 'Shadowy' ? ['Mystery', '/ˈmɪstəri/', 'n', 'Điều bí ẩn', 'B1', 'Every spy mission starts with a mystery.'] : row)),
};

// Đảm bảo Clean ở abstract_life không đụng 'Clean' verb ở actions_sports:
// Chuyển 'Clean' (adj) -> 'Pure' (/pjʊər/, adj, 'Tinh khiết', 'B1') để 100% không trùng `en`!
CN_RAW_WORDS.abstract_life = CN_RAW_WORDS.abstract_life.map((row) =>
  row[0] === 'Clean'
    ? ['Pure', '/pjʊər/', 'adj', 'Tinh khiết', 'B1', 'Mountain springs carry pure fresh water.']
    : row,
);

function normalizeText(str) {
  return String(str || '')
    .trim()
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getTopicMetadata() {
  return CN_TOPICS.map((t) => ({
    ...t,
    count: Array.isArray(CN_RAW_WORDS[t.id]) ? CN_RAW_WORDS[t.id].length : 0,
  }));
}

function getTotalWordCount() {
  return CN_TOPICS.reduce(
    (sum, t) => sum + (Array.isArray(CN_RAW_WORDS[t.id]) ? CN_RAW_WORDS[t.id].length : 0),
    0,
  );
}

function resolveTopicIds(selectedTopics) {
  if (!selectedTopics || selectedTopics === 'all') {
    return CN_TOPICS.map((t) => t.id);
  }
  const list = Array.isArray(selectedTopics) ? selectedTopics : [selectedTopics];
  if (list.length === 0 || list.includes('all')) {
    return CN_TOPICS.map((t) => t.id);
  }
  const valid = new Set(CN_TOPICS.map((t) => t.id));
  const filtered = list.filter((id) => valid.has(id));
  return filtered.length > 0 ? Array.from(new Set(filtered)) : CN_TOPICS.map((t) => t.id);
}

function getCandidateWords(topics = ['all'], level = 'all') {
  const topicIds = resolveTopicIds(topics);
  const topicMap = new Map(CN_TOPICS.map((t) => [t.id, t]));
  const lvl = ['A1', 'A2', 'B1', 'B2'].includes(level) ? level : 'all';
  const list = [];

  for (const tid of topicIds) {
    const entries = CN_RAW_WORDS[tid] || [];
    const meta = topicMap.get(tid);
    for (const [en, ipa, pos, vi, wordLevel, example] of entries) {
      if (lvl !== 'all' && wordLevel !== lvl) continue;
      list.push({
        key: en.toLowerCase(),
        en,
        ipa,
        pos,
        vi,
        level: wordLevel,
        example,
        topic: tid,
        topicName: meta ? meta.name : tid,
        topicIcon: meta ? meta.icon : '🔤',
      });
    }
  }
  return list;
}

function shuffleWithRng(arr, rng = Math.random) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pickBoardWords(topics = ['all'], level = 'all', usedSet = null, count = 25, rng = Math.random) {
  let candidates = getCandidateWords(topics, level);
  // Nới lỏng tự động nếu lọc chủ đề + level hẹp hơn 25 từ
  if (candidates.length < count && level !== 'all') {
    candidates = getCandidateWords(topics, 'all');
  }
  if (candidates.length < count) {
    candidates = getCandidateWords(['all'], 'all');
  }

  let pool = candidates;
  if (usedSet instanceof Set && usedSet.size > 0) {
    const unused = candidates.filter((w) => !usedSet.has(w.key));
    if (unused.length >= count) {
      pool = unused;
    } else {
      // Đủ chu kỳ lặp thì xóa dấu trong tập ứng viên hiện tại để xoay vòng
      for (const w of candidates) {
        usedSet.delete(w.key);
      }
      pool = candidates;
    }
  }

  const picked = shuffleWithRng(pool, rng).slice(0, count);
  if (usedSet instanceof Set) {
    for (const w of picked) {
      usedSet.add(w.key);
    }
  }
  return picked;
}

// Mở rộng kho từ Oxford 3000 từ ./vocab/<topic>.js
for (const topic of CN_TOPICS) {
  const extra = require(`./vocab/${topic.id}`);
  if (Array.isArray(extra) && Array.isArray(CN_RAW_WORDS[topic.id])) {
    CN_RAW_WORDS[topic.id].push(...extra);
  }
}

module.exports = {
  CN_TOPICS,
  CN_LEVELS,
  CN_RAW_WORDS,
  normalizeText,
  getTopicMetadata,
  getTotalWordCount,
  resolveTopicIds,
  getCandidateWords,
  pickBoardWords,
};
