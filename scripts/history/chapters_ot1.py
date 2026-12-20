"""Chapter notes, Genesis to 2 Samuel. See chapters_nt.py for the format."""

CHAPTERS = {}


def note(b, c, title, text, finds=(), src=()):
    CHAPTERS[(b, c)] = {"title": title, "text": text, "finds": list(finds), "sources": list(src)}


# ---------------------------------------------------------------- Genesis
note(1, 1, "Creation in its ancient setting",
     "Other peoples of the ancient Near East told creation stories too. The Babylonian Enuma Elish describes the god Marduk defeating the sea goddess Tiamat and making the sky and earth from her body. Genesis 1 shares the picture of a watery deep and a dome-like sky, but tells it very differently: one God creates by speaking, without battle, and the sun and moon (worshipped elsewhere) are simply lamps he sets in place. Humans are made in God's image to rule as his representatives, a role other cultures gave only to kings.",
     [("enuma_elish", "The best-known ancient creation story to compare with Genesis 1, highlighting both shared imagery and sharp differences.")],
     ["wp:Enūma Eliš", "wp:Genesis creation narrative"])
note(1, 2, "Eden and the rivers",
     "Genesis 2 places Eden where four rivers divide. Two are well known: the Tigris (Hiddekel) and the Euphrates, the great rivers of Mesopotamia. The Pishon and Gihon are uncertain; suggestions include channels in southern Iraq, rivers in Arabia, or the Nile. The picture of a garden watered by rivers fits Mesopotamia, where royal gardens and irrigation were signs of wealth. The garden is also described like a sanctuary, with gold, precious stones and cherubim guarding it, themes later used for the tabernacle and temple.",
     [], ["wp:Garden of Eden", "wp:Tigris", "wp:Euphrates"])
note(1, 6, "The flood among ancient flood stories",
     "Mesopotamian literature has several flood stories. In the Atrahasis epic and in Tablet XI of Gilgamesh, the gods send a flood, one man is warned, builds a boat, saves animals and, when the waters fall, sends out birds and offers a sacrifice. The likenesses to Genesis 6-9 are striking. The differences matter too: in Genesis the flood comes from one God's judgment on violence, not the gods' annoyance at human noise, and Noah is saved by grace and given a covenant. Scholars debate whether these stories share a memory of a real flood or a common literary tradition.",
     [("gilgamesh11", "Its flood story, deciphered by George Smith in 1872, caused a sensation for its parallels with Noah, including the release of birds."),
      ("atrahasis", "An older flood story that, like Genesis, links creation of humans with a later flood.")],
     ["wp:Gilgamesh flood myth", "wp:Atra-Hasis"])
note(1, 11, "Babel and the ziggurats",
     "The tower of Babel recalls the ziggurats, stepped temple-towers of Mesopotamia built of baked brick and bitumen, just as verse 3 describes. Babylon's own ziggurat, Etemenanki ('house of the foundation of heaven and earth'), stood about 90 metres high; only its base survives. Ur, from where Abram's family set out (11:31), has a well-preserved ziggurat from about 2100 BC. The phrase 'whose top may reach unto heaven' echoes the way Babylonian kings boasted about their towers. Genesis plays on the name: Babel sounds like the Hebrew for 'confuse'.",
     [], ["wp:Etemenanki", "wp:Ziggurat", "wp:Ur"])
note(1, 12, "Abram's journey",
     "Abram travels from Harran in northern Mesopotamia to Canaan and then to Egypt in a famine. Movement of herding groups between these regions is well attested in the early second millennium BC: the Mari letters describe tribal groups moving with flocks, and an Egyptian tomb painting at Beni Hasan (about 1890 BC) shows a party of Semitic people arriving in Egypt with donkeys and goods. Shechem, Bethel and the Negev, Abram's stopping places, were all real settlements. Scholars disagree over how far these parallels help date the patriarchs.",
     [("mari", "Letters describe herding tribes moving between Mesopotamia and Syria, the kind of life Genesis gives Abram's family.")],
     ["wp:Abraham", "wp:Mari, Syria"])
note(1, 14, "The war of the kings",
     "Genesis 14 describes four kings from the east, including Amraphel of Shinar and Chedorlaomer of Elam, raiding the cities of the plain. Elam (south-west Iran) did control parts of Mesopotamia at times, and royal names built with the Elamite element 'Kudur-' are known, but none of these four kings has been firmly identified outside the Bible. The chapter also introduces Melchizedek, king of Salem (usually taken as Jerusalem) and priest of 'God Most High', a title for the highest god also found in other West Semitic texts.",
     [], ["wp:Genesis 14", "wp:Melchizedek"])
note(1, 15, "A covenant ceremony",
     "God makes a covenant with Abram through a ritual: animals are cut in half and a smoking firepot passes between them. Similar rites are known from the ancient Near East, where a party to a treaty walked between slaughtered animals, in effect saying 'may this happen to me if I break my word'. A Mari text speaks of 'killing a donkey' to make a treaty, and Jeremiah 34:18 refers to the same practice in Judah. Here only God passes through, binding himself alone to keep the promise.",
     [("mari", "Mari letters use the phrase 'to kill a donkey' for making a covenant between groups.")],
     ["wp:Covenant (biblical)"])
note(1, 16, "Hagar and ancient family law",
     "Sarai's giving of her servant Hagar to Abram so that she might 'obtain children by her' matches customs in ancient marriage contracts. Old Assyrian and Nuzi documents provide that a childless wife could give a slave woman to her husband, and that the slave's children would count as the wife's. The Code of Hammurabi also deals with slave women who bore children and then claimed equality with their mistress, much like the tension in this chapter. Such customs lasted a long time, so they do not fix the date of the story.",
     [("nuzi", "Marriage contracts include clauses for a childless wife to provide a slave woman to her husband."),
      ("hammurabi", "Laws 144-147 deal with a slave woman who bears children and then rivals her mistress.")],
     ["wp:Nuzi", "wp:Code of Hammurabi"])
note(1, 23, "Buying the cave of Machpelah",
     "Abraham buys a burial cave at Hebron from Ephron 'the Hittite', after a polite public bargaining at the city gate, weighing out 400 shekels of silver 'current money with the merchant'. The negotiation, with its offer of a free gift that is really an opening price, fits Near Eastern custom. Who these 'Hittites' were is debated: they may be a local Canaanite group rather than the empire of Anatolia. The traditional cave is beneath the Herodian enclosure in Hebron, the Cave of the Patriarchs.",
     [], ["wp:Cave of the Patriarchs", "wp:Hittites", "wp:Hebron"])
note(1, 24, "Camels in Genesis",
     "Abraham's servant travels with ten camels. When camels were domesticated in the Levant is debated. Radiocarbon dates on camel bones from the copper mines of the Aravah show domesticated camels in large numbers only from the late 10th century BC, and some scholars take camel references in Genesis as details from later storytellers. Others point to earlier evidence of camels in the wider region (for example in Mesopotamia and Arabia) and argue that a few camels owned by a wealthy herder are possible earlier.",
     [("timna_camels", "Radiocarbon dates put large-scale use of domestic camels in the southern Levant around 930 BC, fuelling the debate over Genesis.")],
     ["wp:Camel", "wp:Timna Valley"])
note(1, 31, "Rachel and the household gods",
     "Rachel steals her father Laban's 'teraphim', household images. Small figurines of gods or ancestors were kept in homes across the ancient Near East. Older scholarship, using the Nuzi tablets, argued that holding the household gods gave a claim to the family inheritance; later study has weakened that link, and the gods may simply have been objects of worship or protection that Laban wanted back. The covenant heap of stones Laban and Jacob set up as a boundary marker also fits ancient practice.",
     [("nuzi", "Once used to argue that household gods carried inheritance rights; this reading is now disputed.")],
     ["wp:Teraphim", "wp:Nuzi"])
note(1, 37, "Joseph sold for twenty shekels",
     "Joseph's brothers sell him to traders going down to Egypt with spices, gum and myrrh, for 20 shekels of silver. Kenneth Kitchen pointed out that 20 shekels matches the average price of a slave in the early second millennium BC (in the Code of Hammurabi and Mari documents); prices rose later to 30 shekels and more. Other scholars caution that prices varied. The Ishmaelite and Midianite caravans on the route from Gilead to Egypt reflect the trade in aromatics that linked Arabia, Transjordan and Egypt.",
     [("hammurabi", "Gives price levels for slaves in the period, used to compare with Joseph's 20 shekels.")],
     ["wp:Joseph (Genesis)"])
note(1, 41, "Pharaoh's dreams and the Nile",
     "Egypt's harvests depended on the yearly Nile flood; a low flood meant famine. Egyptian texts record famines and the storing of grain in state granaries, and dream interpretation was a recognised skill, with surviving 'dream books'. Joseph's investiture with a ring, linen robes and a gold chain matches Egyptian scenes of officials being honoured, and his Egyptian name and marriage into a priestly family of On (Heliopolis) fit the setting. No Egyptian record names Joseph; his time is placed either in the Middle Kingdom or under the Semitic Hyksos rulers.",
     [], ["wp:Joseph (Genesis)", "wp:Hyksos"])
note(1, 47, "Settling in Goshen",
     "Jacob's family settles in Goshen, in the eastern Nile Delta. Excavations at Tell el-Dab'a (ancient Avaris) by Manfred Bietak revealed a large population of Semitic origin living there from about 1800 BC, with Canaanite-style houses, tombs and pottery, eventually ruling Egypt as the Hyksos. This shows that people from Canaan did settle in the Delta in large numbers. Whether this relates to Israel's ancestors is debated; some scholars see a cultural memory behind the stories rather than direct evidence. Joseph's land policy, making farmers pay a fifth of their harvest to Pharaoh, reflects Egypt's state-run agriculture.",
     [("pi_ramesses", "Excavations at Avaris show Semitic settlers living in the eastern Delta, the region Genesis calls Goshen.")],
     ["wp:Avaris", "wp:Hyksos"])
note(1, 50, "Embalming Jacob and Joseph",
     "Jacob is embalmed by Egyptian physicians over forty days and mourned for seventy, and Joseph is embalmed and placed in a coffin in Egypt. Egyptian mummification took about seventy days in all, including a period of drying the body in natron, so the figures fit Egyptian practice. Joseph's age at death, 110, was the ideal lifespan in Egyptian texts. Joshua 24:32 says Joseph's bones were later buried at Shechem. Joseph's coffin would have been an Egyptian-style wooden sarcophagus, which Israel carried with them at the exodus (Exodus 13:19).",
     [], ["wp:Mummy", "wp:Joseph (Genesis)"])

# ---------------------------------------------------------------- Exodus
note(2, 1, "Pithom and Raamses",
     "The Israelites build the store cities Pithom and Raamses. Raamses is usually identified with Pi-Ramesses, the huge Delta capital built by Ramesses II (about 1279-1213 BC) at Qantir, beside old Avaris. This is one reason many date the exodus to the 13th century BC. Others hold that the name was updated by a later writer, and prefer an earlier date based on 1 Kings 6:1. Pithom is often placed at Tell el-Maskhuta or Tell er-Retaba in the Wadi Tumilat, though the evidence for each is debated.",
     [("pi_ramesses", "Ramesses II's capital in the Delta, the likely 'Raamses' of Exodus 1:11.")],
     ["wp:Pi-Ramesses", "wp:Pithom", "wp:The Exodus"])
note(2, 2, "Moses in the basket",
     "Moses' name is probably Egyptian (as in Ahmose or Thutmose, '-mose' meaning 'born'), though the text gives a Hebrew wordplay. The story of a baby placed in a reed basket sealed with pitch has a parallel in the legend of Sargon of Akkad, who said his mother set him in a basket of rushes on the river. Some scholars see literary borrowing; others note that abandoning children by the river was a real practice. The setting of a royal princess bathing in the Nile fits Egyptian court life.",
     [], ["wp:Moses", "wp:Sargon of Akkad"])
note(2, 5, "Bricks without straw",
     "Mud bricks were Egypt's everyday building material, made from Nile mud mixed with straw or chaff to stop them cracking. A tomb painting of the vizier Rekhmire (15th century BC) shows foreign workers making bricks under taskmasters with rods, and a papyrus from the time of Ramesses II records brick quotas and shortages of straw. Many bricks from Pi-Ramesses carry the king's name. These sources show the kind of forced labour Exodus describes, though they do not mention Israel. Pharaoh's charge that the people were 'idle' echoes the language of officials who set work quotas in surviving Egyptian texts.",
     [], ["wp:Mudbrick", "wp:The Exodus"])
note(2, 12, "When was the exodus?",
     "The exodus is one of the most debated events in the Bible. 1 Kings 6:1 places it 480 years before Solomon's temple, about 1446 BC. The mention of Raamses and evidence of new settlement in Canaan point many to about 1260 BC. Some scholars think the story grew from smaller movements of people out of Egypt, or from memories of Egyptian rule in Canaan. No Egyptian record mentions it, which is not surprising since Egypt rarely recorded defeats. By about 1208 BC the Merneptah Stele names Israel as a people in Canaan.",
     [("merneptah", "Shows that a people called Israel existed in Canaan by about 1208 BC, setting a latest possible date for their arrival.")],
     ["wp:The Exodus", "wp:Merneptah Stele"])
note(2, 14, "Crossing the sea",
     "The Hebrew 'yam suph' is traditionally translated 'Red Sea' but literally means 'sea of reeds'. Proposed crossing places include the lakes along the line of today's Suez Canal (the Bitter Lakes, Lake Timsah), a lagoon on the Mediterranean coast (Lake Sirbonis), and the Gulf of Suez or Aqaba. The places named, Pi-hahiroth, Migdol and Baal-zephon, have not been securely located. Egypt guarded its eastern border with forts along the 'Ways of Horus', which may explain why the Israelites did not take the coastal road (13:17).",
     [], ["wp:Crossing the Red Sea", "wp:The Exodus"])
note(2, 19, "Where is Mount Sinai?",
     "Christian tradition since at least the 4th century places Mount Sinai at Jebel Musa in southern Sinai, where St Catherine's Monastery stands. Other proposals include Jebel Serbal, mountains in northern Sinai near Kadesh Barnea, and Jebel al-Lawz in north-west Arabia (in ancient Midian, where Moses had lived). Each has supporters and problems; none has firm archaeological proof, which is unsurprising for a camp of nomads. The text itself names the mountain both Sinai and Horeb and places it about eleven days' journey from Kadesh Barnea (Deuteronomy 1:2), a detail used in the debate.",
     [], ["wp:Biblical Mount Sinai", "wp:Saint Catherine's Monastery"])
note(2, 20, "The Ten Commandments and ancient law",
     "The Ten Commandments open with a historical preface ('I am the Lord... which have brought thee out of Egypt') before the obligations, like ancient treaties which began by naming the great king and recalling his kindness. The commandments themselves are unusual: they are short, absolute and address worship, the Sabbath and inner desire (coveting) as well as crime. Ancient law codes such as Hammurabi's are case laws ('if a man does X, then Y'). A weekly day of rest for everyone, including slaves and animals, has no clear parallel elsewhere.",
     [("hammurabi", "A law code to compare and contrast with the form of the Ten Commandments.")],
     ["wp:Ten Commandments", "wp:Hittites"])
note(2, 21, "The Covenant Code and Hammurabi",
     "Exodus 21-23, the 'Book of the Covenant', resembles older law collections. Several laws are close to Hammurabi's: the goring ox (21:28-36; Hammurabi 250-252), injury to a pregnant woman (21:22-25; Hammurabi 209-214) and 'eye for eye' (21:24; Hammurabi 196-200). But the Bible's laws treat a slave's life as worth protecting, limit debt slavery to six years and do not punish people by mutilation for property crimes, as Hammurabi sometimes did. Whether Israel borrowed directly or shared a common legal tradition is debated.",
     [("hammurabi", "Contains close parallels to the laws on the goring ox, injuries and retaliation in this chapter.")],
     ["wp:Covenant Code", "wp:Code of Hammurabi"])
note(2, 25, "The tabernacle",
     "The tabernacle was a portable tent-shrine of wooden frames overlaid with gold and covered with curtains and skins. Portable shrines and tent-like structures with frames are known from Egypt, such as the gilded shrines and canopy found in Tutankhamun's tomb, and Ramesses II's military camp at Kadesh was laid out with the king's tent in the centre, like Israel's camp around the tabernacle. Some scholars see the tabernacle as a later idealised picture modelled on the temple; others see an early tradition.",
     [], ["wp:Tabernacle", "wp:Ark of the Covenant"])
note(2, 32, "The golden calf",
     "The bull was a common symbol of strength and divinity in the ancient Near East: the storm god Baal and the high god El were linked with bulls, and gods were often shown standing on a bull's back. Aaron's calf may have been meant as a pedestal or image of the Lord himself ('these be thy gods... which brought thee up', 32:4), which is how Jeroboam later used calves at Dan and Bethel (1 Kings 12). A small bronze calf in a shrine at Ashkelon (about 1600 BC) shows what such images looked like.",
     [("ugarit", "Ugaritic texts call the high god El 'the Bull', showing why a calf could represent a god.")],
     ["wp:Golden calf", "wp:Ugaritic texts"])

# ---------------------------------------------------------------- Leviticus
note(3, 11, "Food laws and pig bones",
     "Leviticus 11 forbids pork among other animals. Archaeologists have noticed that pig bones are almost absent from Iron Age villages in the central highlands, where Israel emerged, while they are common at Philistine sites on the coast. Some take this as a sign of Israelite identity already in the 12th-11th centuries BC; others warn that diet also depended on environment and economy. Either way, the food laws marked Israel off as a holy people (11:44-45). The list also forbids shellfish and some birds; the principle behind the categories is discussed by both Jewish and Christian interpreters.",
     [], ["wp:Kashrut", "wp:Philistines"])
note(3, 16, "The Day of Atonement",
     "On the Day of Atonement the high priest entered the Most Holy Place, and a goat was sent into the wilderness bearing the people's sins 'to Azazel'. Elimination rites in which an animal carries away evil are known from Hittite texts and from Ebla, centuries earlier. Leviticus places such a rite within Israel's worship of one God. The day remains the holiest in the Jewish calendar (Yom Kippur), and the letter to the Hebrews reads it as a picture of Christ's work.",
     [("ebla", "Ebla texts describe a ritual of driving a goat into the wilderness to purify a palace, an ancient parallel to the scapegoat.")],
     ["wp:Day of Atonement", "wp:Scapegoat"])
note(3, 23, "The farming year and the feasts",
     "The feasts of Leviticus 23 follow the farming year of Canaan: Passover and the barley harvest in spring, Pentecost (Weeks) and the wheat harvest seven weeks later, and Tabernacles after the fruit and grape harvest in autumn. The Gezer Calendar, a schoolboy-style list from the 10th century BC, sets out the same agricultural year: months of harvesting olives, sowing, flax, barley, wheat, pruning vines and summer fruit. Its months of olive harvest, flax pulling and barley and wheat harvest line up closely with the festival seasons of Leviticus.",
     [("gezer_calendar", "Lists the months of the farming year in Canaan, the cycle behind Israel's harvest festivals.")],
     ["wp:Gezer calendar", "wp:Shavuot", "wp:Sukkot"])

# ---------------------------------------------------------------- Numbers
note(4, 6, "The Priestly Blessing on silver",
     "'The Lord bless thee, and keep thee...' (6:24-26). In 1979 Gabriel Barkay excavated a burial cave at Ketef Hinnom in Jerusalem and found two tiny silver scrolls, worn as amulets, inscribed with a form of this blessing. They date to the late 7th or early 6th century BC, before the Babylonian destruction, and are the oldest known texts that match words of the Bible, centuries older than the Dead Sea Scrolls. They also contain the divine name YHWH. They show that this blessing was already treasured in Jerusalem in Jeremiah's day.",
     [("ketef_hinnom", "The oldest known copies of a biblical text, quoting this very blessing.")],
     ["im_ketef", "mfa_ketef", "wp:Ketef Hinnom"])
note(4, 13, "The spies, Hebron and the Anakim",
     "The spies travel from the Wilderness of Zin to Hebron and the valley of Eshcol, returning with a huge cluster of grapes. The hills around Hebron are still known for vineyards. Hebron is said to have been built 'seven years before Zoan in Egypt' (13:22); Zoan is Tanis in the Delta. The 'sons of Anak' (Anakim), giants of the land, may be connected with names in the Egyptian Execration Texts (19th-18th century BC), which curse rulers of a people called Iy-'anaq, though the link is uncertain.",
     [], ["wp:Anakim", "wp:Hebron"])
note(4, 21, "The bronze serpent",
     "Moses makes a bronze serpent on a pole to heal those bitten by snakes; Hezekiah later destroyed it because people burned incense to it (2 Kings 18:4). At Timna, a copper-mining site in the Aravah south of the Dead Sea, archaeologists found a small copper snake with a gilded head in a desert shrine used in the 12th century BC, a striking parallel from the same region and metal. Jesus referred to this chapter in John 3:14. The shrine was used by Egyptian-run miners and later by Midianites, a people linked with Moses' family in the Bible.",
     [("timna_serpent", "A copper serpent from a shrine in the same desert region where Numbers sets the story.")],
     ["wp:Nehushtan", "wp:Timna Valley"])
note(4, 22, "Balaam outside the Bible",
     "In 1967 a Dutch team at Deir Alla in the Jordan Valley found an ink inscription on fallen wall plaster, dated about 800 BC. It tells of 'Balaam son of Beor, a seer of the gods', to whom the gods appeared at night with a vision of disaster. This is the same name and title as the prophet hired by Balak in Numbers 22-24. It shows that Balaam was remembered as a famous seer east of the Jordan, independently of the Bible, several centuries after the time Numbers describes.",
     [("deir_alla", "Names 'Balaam son of Beor', a seer, in a non-biblical text from Jordan.")],
     ["wp:Deir Alla Inscription", "wp:Balaam"])
note(4, 33, "The wilderness route",
     "Numbers 33 lists about forty stopping places from Egypt to Moab. Only a few can be identified with confidence, such as Kadesh Barnea (often placed at Ain el-Qudeirat in north-east Sinai) and Ezion-geber near the Gulf of Aqaba. Excavations at Kadesh Barnea found fortresses of the later Judean kingdom but no remains from the Late Bronze Age, which some see as a problem for the story and others as expected for a nomadic camp. Egyptian route lists also name some stations along the way through the Transjordan.",
     [], ["wp:Kadesh Barnea", "wp:Stations of the Exodus"])

# ---------------------------------------------------------------- Deuteronomy
note(5, 1, "A covenant in treaty form",
     "Deuteronomy is laid out like an ancient treaty between a great king and his servant people: introduction of the speaker (1:1-5), history of past dealings (1-3), stipulations (4-26), arrangements for reading and storing the text, witnesses (heaven and earth) and blessings and curses (27-28). Hittite treaties of the 14th-13th century BC follow this pattern closely, and so, in other ways, do Assyrian loyalty oaths of the 7th century BC. Scholars use the comparison to argue both for an early and for a late date.",
     [("hittite_treaties", "Their pattern of history, laws, witnesses and blessings and curses closely matches the shape of Deuteronomy.")],
     ["wp:Book of Deuteronomy", "wp:Hittites"])
note(5, 6, "The Shema",
     "'Hear, O Israel: The Lord our God is one Lord' (6:4) became the central confession of Judaism. The command to bind the words on the hand and between the eyes and to write them on doorposts led to the use of tefillin (phylacteries) and mezuzot. Tefillin and mezuzah parchments, some with Deuteronomy 6, were found at Qumran and other sites in the Judean desert, from the 1st century BC and 1st century AD. Jesus quoted the Shema as the first commandment (Mark 12:29).",
     [("dss", "Qumran caves held tiny tefillin and mezuzah parchments containing this passage.")],
     ["wp:Shema Yisrael", "wp:Tefillin"])
note(5, 27, "The altar on Mount Ebal",
     "Moses commands an altar on Mount Ebal near Shechem, built in Joshua 8:30-35. In the 1980s Adam Zertal excavated an Iron Age I structure on Ebal filled with ash and animal bones (mostly young sheep, goats and cattle) and identified it as an altar, possibly Joshua's. Other archaeologists think it was a farmhouse or watchtower. In 2022 a team announced a tiny folded lead 'curse tablet' from the site's spoil with an early inscription; its reading and dating are strongly disputed.",
     [("ebal_site", "A disputed Iron Age I structure that its excavator identified as the altar of this chapter.")],
     ["wp:Mount Ebal", "wp:Mount Ebal site"])
note(5, 28, "Blessings and curses",
     "The long list of curses in Deuteronomy 28 is very like those in Assyrian loyalty oaths, especially the Succession Treaties of Esarhaddon (672 BC), which vassal kings, possibly including Manasseh of Judah, had to swear. Some curses appear in almost the same order, such as a sky of bronze and earth of iron (28:23). Many scholars think Deuteronomy deliberately turned Assyrian treaty language around: Israel's loyalty belongs to the Lord, not to the king of Assyria. Others see the shared language as standard treaty style across centuries.",
     [("esarhaddon_treaties", "Its curses closely parallel Deuteronomy 28, including the bronze sky and iron earth.")],
     ["wp:Esarhaddon"])

# ---------------------------------------------------------------- Joshua
note(6, 2, "Rahab's house on the wall",
     "Rahab lets the spies down by a rope because 'her house was upon the town wall'. At Jericho, Ernst Sellin's German team and later Kathleen Kenyon found houses built against and between the Middle Bronze Age fortification walls, on the slope above the stone revetment. The date of these remains is tied up with the wider Jericho debate (see chapter 6). Flax stalks drying on the roof fit the spring harvest season in the Jordan Valley. Rahab's scarlet cord in the window marked her house for rescue, a detail that assumes the house was visible on the outer wall.",
     [("jericho", "Houses built against the city walls illustrate how Rahab's house could be 'on the wall'.")],
     ["wp:Jericho", "mdpi_jericho"])
note(6, 6, "The fall of Jericho: a long debate",
     "Jericho (Tell es-Sultan) has been dug for over a century. In the 1930s John Garstang found collapsed walls and a burnt city and dated it to about 1400 BC, matching an early exodus. In the 1950s Kathleen Kenyon redated that destruction to about 1550 BC and found almost no city in the 13th century BC. Radiocarbon tests on burnt grain later supported a 16th-century date. Bryant Wood has argued from pottery for about 1400 BC. Scholars still disagree on the dates, on erosion of later layers, and on how the evidence relates to Joshua.",
     [("jericho", "The site whose destruction layer, fallen walls and stored grain lie at the heart of the debate.")],
     ["mdpi_jericho", "radiocarbon_jericho", "natgeo_jericho", "wp:Tell es-Sultan"])
note(6, 8, "Where was Ai?",
     "Ai ('the ruin') is traditionally placed at et-Tell near Bethel. Excavations there found a large Early Bronze Age city destroyed about 2400 BC, then nothing until a small village around 1200 BC, so there was no city for Joshua to conquer at any proposed date. Some scholars conclude that the story explains an ancient ruin; others argue that Ai was elsewhere. Bryant Wood and Scott Stripling excavated Khirbet el-Maqatir nearby and identified a small Late Bronze fortress there as Ai; this identification is not widely accepted.",
     [], ["wp:Ai (Canaan)", "wp:Khirbet el-Maqatir"])
note(6, 9, "The Gibeonites",
     "The Gibeonites trick Joshua into a treaty with worn-out sacks and mouldy bread. Gibeon is identified with el-Jib, north-west of Jerusalem, where James Pritchard found jar handles stamped 'Gibeon' in the 1950s. Excavations found a large Iron Age town with wine cellars and the great pool (see 2 Samuel 2), but little from the Late Bronze Age, apart from tombs. Joshua 10 tells how five Amorite kings attacked Gibeon for making peace with Israel. The Gibeonites became woodcutters and water carriers for the sanctuary, and Gibeon later had a 'great high place' where Solomon worshipped (1 Kings 3:4).",
     [("gibeon_pool", "Jar handles inscribed 'Gibeon' from this site confirm the location of the city.")],
     ["wp:Gibeon (ancient city)", "wp:Pool of Gibeon"])
note(6, 11, "Hazor burned",
     "Joshua 11 says Hazor was 'the head of all those kingdoms' and that Joshua burned it. Tel Hazor in Upper Galilee was the largest city in Canaan, about 80 hectares; Amarna letters and Mari tablets mention its king. Excavations by Yigael Yadin and later Amnon Ben-Tor found a fierce destruction in the 13th century BC, with burnt palaces and deliberately broken statues of gods and kings. Ben-Tor attributes it to the Israelites; others suggest rival Canaanites, Egyptians or the Sea Peoples.",
     [("hazor", "Shows the great city of Canaan destroyed by fire in the 13th century BC, with its statues mutilated.")],
     ["wp:Tel Hazor"])
note(6, 24, "Covenant at Shechem",
     "Joshua gathers the tribes at Shechem to renew the covenant and sets up a great stone 'under an oak, that was by the sanctuary'. Shechem is Tell Balata, near modern Nablus, between Mount Ebal and Mount Gerizim. Excavations uncovered a massive Middle Bronze Age fortress-temple that continued in use into the Late Bronze Age, with a large standing stone in its courtyard. Many identify it with the temple of Baal-berith or El-berith ('lord/god of the covenant') in Judges 9. Joshua's large stone set up as a witness recalls the standing stones (massebot) found at many sanctuaries of the time.",
     [], ["wp:Shechem", "wp:Tel Balata"])

# ---------------------------------------------------------------- Judges
note(7, 1, "Villages in the hills",
     "Judges describes tribes settling the hill country while the Canaanites held the plains and their iron chariots. Archaeological surveys found a dramatic rise in small, unwalled villages in the central highlands around 1200-1000 BC, from a few dozen to several hundred, with pillared 'four-room' houses, terraced fields, plastered cisterns and storage pits. Many scholars identify these villagers with early Israel, though how they arrived (conquest, peaceful settlement or from within Canaanite society) is debated. Judges 1 itself admits that many Canaanite cities were not taken, a picture that fits this gradual pattern.",
     [], ["wp:Four-room house", "wp:Book of Judges"])
note(7, 4, "Deborah, Barak and Jabin of Hazor",
     "Deborah and Barak defeat Sisera, commander of 'Jabin king of Canaan, that reigned in Hazor'. Joshua 11 also names a Jabin of Hazor, so some see the same story told twice; others think Jabin was a dynastic name. A Mari letter from the 18th century BC names a king of Hazor called Ibni-Addu, which some scholars connect with the name Jabin. The battle at the Kishon river, where Sisera's chariots got bogged down (5:21), fits the marshy Jezreel Valley in a sudden storm.",
     [("mari", "Mari letters mention Hazor and a king named Ibni-Addu, possibly linked with the name Jabin.")],
     ["wp:Tel Hazor", "wp:Deborah"])
note(7, 9, "Abimelech and the tower of Shechem",
     "Abimelech burns about a thousand people who took refuge in 'the hold of the house of the god Berith' at Shechem. Excavations at Tell Balata uncovered a massive fortress-temple with walls about five metres thick, built in the Middle Bronze Age and used into the early Iron Age. Many scholars identify it with this temple of El-berith (Baal-berith) and its tower. Shechem shows a destruction in the 12th century BC, which some link with Abimelech. The story of Jotham's fable from Mount Gerizim (9:7) suits the site, which overlooks the city from the south.",
     [], ["wp:Shechem", "wp:Tel Balata"])
note(7, 13, "The Philistines",
     "The Philistines came from the Aegean world as part of the 'Sea Peoples' who attacked Egypt around 1175 BC; Ramesses III's reliefs at Medinet Habu show them in feathered headdresses. They settled five cities (Gaza, Ashkelon, Ashdod, Ekron, Gath) and brought Aegean-style pottery, hearths and foods. DNA from burials at Ashkelon (published 2019) showed a European-linked ancestry among the early Philistines that soon mixed with locals, matching the Bible's picture of them as newcomers from 'Caphtor' (Crete). The story of Samson moves between Israelite Zorah and Philistine Timnah, a border zone excavated at Tel Batash.",
     [("gath", "One of the five Philistine cities, excavated over decades at Tell es-Safi.")],
     ["wp:Philistines", "wp:Tell es-Safi"])
note(7, 16, "Samson and the temple of Dagon",
     "Samson pulls down a Philistine temple by pushing apart the two central pillars on which it rested. At Tell Qasile, in modern Tel Aviv, Amihai Mazar excavated a Philistine temple of the 12th-11th century BC whose roof was held up by two wooden pillars on stone bases set close together in the main hall. A similar layout was found at Gath. This shows that the arrangement in the story matches real Philistine temple design. The Philistine lords' gathering for a great sacrifice to Dagon shows how temples served as places for public feasts.",
     [], ["wp:Samson", "wp:Dagon"])

# ---------------------------------------------------------------- Ruth
note(8, 1, "Moab, across the Dead Sea",
     "Elimelech's family moves from Bethlehem to Moab in a famine. Moab, on the plateau east of the Dead Sea, often received more rain than the Judean hills and was within a few days' walk. Moabite and Israelite languages were very close, as the Mesha Stele shows. Relations between the two peoples swung between kinship and hostility; Deuteronomy 23:3 excluded Moabites from the assembly, which makes the welcome of Ruth the Moabitess into David's ancestry striking. Naomi's return 'at the beginning of barley harvest' places the story in early spring.",
     [("mesha", "Written in Moabite, a language very close to Hebrew, showing how near Ruth's homeland was culturally.")],
     ["wp:Moab", "wp:Book of Ruth"])
note(8, 4, "Business at the city gate",
     "Boaz settles the redemption of Naomi's land at the town gate, before ten elders, sealing it by handing over a sandal. City gates were the town's court and market: excavated Iron Age gates at Dan, Gezer, Megiddo and Lachish have benches along the sides of the chambers where elders could sit. Handing over a sandal to confirm a property transfer is explained in the text as an old custom; similar symbolic gestures appear in Nuzi documents. The genealogy at the end links Ruth to David, which helps explain why the story was preserved.",
     [], ["wp:Book of Ruth", "wp:Tel Dan"])

# ---------------------------------------------------------------- 1 Samuel
note(9, 1, "Shiloh",
     "Hannah prays at the house of the Lord at Shiloh, where the ark rested. Tel Shiloh lies in the hills north of Bethel. Danish excavations (1920s-30s), Israel Finkelstein (1980s) and Scott Stripling (from 2017) found an Iron Age I settlement with pillared storerooms full of storage jars, and a destruction by fire in the 11th century BC. Jeremiah later pointed to Shiloh's ruin as a warning (Jeremiah 7:12). The exact place of the tabernacle on the site is still sought and debated.",
     [("shiloh", "The site of Israel's early sanctuary, with storerooms and an 11th-century destruction.")],
     ["wp:Shiloh (biblical city)"])
note(9, 4, "The ark captured",
     "Israel is defeated by the Philistines at Aphek and Ebenezer, the ark is captured and Eli dies. Aphek is identified with Tel Aphek (Antipatris) at the source of the Yarkon river, on the edge of Philistine territory. Ebenezer is often placed at Izbet Sartah nearby, a small hill village where an early alphabet inscription (an abecedary) was found. The burnt destruction of Shiloh in the 11th century BC may be connected with the aftermath of this defeat. The Philistines used the ark's capture as a trophy, as ancient armies often carried off the gods of the defeated.",
     [("shiloh", "Its destruction layer may reflect the Philistine victory in this chapter.")],
     ["wp:Ark of the Covenant", "wp:Shiloh (biblical city)"])
note(9, 5, "The ark in Ashdod and Ekron",
     "The Philistines take the ark to Dagon's temple at Ashdod, then to Gath and Ekron. Excavations at Ashdod and at Tel Miqne (Ekron) revealed large Philistine cities with Aegean-style pottery and buildings. At Ekron a 7th-century inscription names its king Achish and the goddess of the temple, confirming the site's identity. Dagon was an older Semitic grain or storm god worshipped across Syria, adopted by the Philistines when they settled. The golden mice and tumours sent back with the ark (6:4) suggest an outbreak of plague spread by rodents.",
     [("ekron", "Confirms Tel Miqne as Philistine Ekron and gives a Philistine king the biblical name Achish.")],
     ["wp:Dagon", "wp:Ashdod", "wp:Ekron Royal Dedicatory Inscription"])
note(9, 13, "The Philistine iron monopoly",
     "1 Samuel 13:19-22 says there was no smith in Israel, so Israelites had to go to the Philistines to sharpen tools, paying a 'pim' for ploughshares. The word pim puzzled translators (the KJV renders 'a file') until stone weights inscribed 'pym' were found, weighing about two-thirds of a shekel. This shows the passage preserves a genuine early term. The idea that the Philistines held a monopoly on iron is debated, since iron working in the region developed gradually. The same chapter shows Israel's army gathering at Gilgal and Michmash, places in the Benjamin hills where Saul's kingdom was based.",
     [], ["wp:Philistines", "wp:Shekel"])
note(9, 17, "David and Goliath in the Valley of Elah",
     "The battle takes place in the Valley of Elah between Socoh and Azekah, a natural route from Philistine Gath into the Judean hills. Overlooking the valley, Khirbet Qeiyafa is a fortified town with two gates dated by radiocarbon to about 1000 BC; its excavator Yosef Garfinkel linked it with Shaaraim (17:52) and the kingdom of David, while other scholars see it as Canaanite, Philistine or northern Israelite. At Gath (Tell es-Safi) an ostracon of the 10th-9th century BC bears two names similar to 'Goliath', showing such names were used there.",
     [("qeiyafa", "A fortress above the battlefield, dated to about David's time; who built it is debated."),
      ("gath", "Goliath's home town; an inscription there carries names like Goliath's.")],
     ["wp:Khirbet Qeiyafa", "bas_minimalist", "jhs_qeiyafa", "wp:Goliath"])
note(9, 31, "Saul's body on the wall of Beth-shan",
     "After Saul dies on Mount Gilboa, the Philistines fasten his body to the wall of Beth-shan and put his armour in the temple of Ashtaroth. Beth-shan (Tel Beth She'an) guarded the junction of the Jezreel and Jordan valleys; excavations show it was an Egyptian garrison town in the Late Bronze Age and early Iron Age, with temples and Egyptian-style buildings. Who controlled it in Saul's day is debated, but its strategic position explains why it mattered. The men of Jabesh-gilead, whom Saul had rescued at the start of his reign, travelled through the night to take his body for burial.",
     [], ["wp:Beit She'an"])

# ---------------------------------------------------------------- 2 Samuel
note(10, 2, "The pool of Gibeon",
     "Abner's and Joab's men meet 'by the pool of Gibeon' for a deadly contest. At el-Jib, James Pritchard uncovered a rock-cut cylindrical pit about 11 metres across with a spiral staircase of 79 steps leading down to water, later extended by a tunnel. It is usually dated to the Iron Age, although whether it already existed in David's time is uncertain. It is the most impressive water system of its kind and a fitting landmark for the meeting. The contest between twelve young men from each side may reflect a custom of representative combat, like David and Goliath.",
     [("gibeon_pool", "A great rock-cut pool at Gibeon, often identified with the pool in this chapter.")],
     ["wp:Pool of Gibeon"])
note(10, 5, "David takes Jerusalem",
     "David captures the Jebusite stronghold of Zion, apparently by way of the 'gutter' or water shaft (tsinnor), and makes it his capital. In the City of David, Charles Warren found a shaft in 1867 that many linked with Joab's climb; later excavations showed it was a natural fissure probably not used in David's time. On the hilltop, the Stepped Stone Structure and Eilat Mazar's Large Stone Structure may be parts of a fortress or palace of this period; their dates and meaning are strongly debated.",
     [("large_stone", "Massive walls identified by Eilat Mazar as David's palace; the date and identification are debated.")],
     ["wp:Large Stone Structure", "wp:Stepped Stone Structure", "wp:Warren's Shaft"])
note(10, 7, "The House of David",
     "God promises David a 'house', a lasting dynasty. In 1993-94 three pieces of a basalt stele were found at Tel Dan, written in Aramaic by a 9th-century BC king of Damascus (probably Hazael). He boasts of killing a king of Israel and a king of the 'House of David' (bytdwd). This is the earliest known mention of David outside the Bible, written about 150 years after his time, and shows that Judah's kings were known abroad as the dynasty of David.",
     [("teldan", "Names the 'House of David', confirming that Judah's royal line traced itself to David.")],
     ["im_teldan", "cojs_teldan", "motb_teldan", "wp:Tel Dan stele"])
note(10, 8, "David's wars with Aram",
     "David defeats Hadadezer of Zobah and the Arameans of Damascus. The Arameans were Aramaic-speaking peoples who formed kingdoms in Syria around 1000 BC; Zobah lay in the Beqaa valley of Lebanon. Assyrian records mention a time of Assyrian weakness around this period, when an Aramean king took territory on the Euphrates, which leaves room for a kingdom like Hadadezer's. Aram-Damascus later became Israel's main rival in the 9th century BC. The chapter also records David's victory over Moab and Edom, and his garrisons in Edom fit the copper trade route south.",
     [], ["wp:Hadadezer ben Rehob", "wp:Aram-Damascus"])
note(10, 11, "Rabbah of the Ammonites",
     "David sends Joab to besiege Rabbah, capital of Ammon, and has Uriah placed where the fighting is fiercest. Rabbah (Rabbath-Ammon) lies under modern Amman, Jordan; its citadel hill shows occupation from the Bronze Age, Ammonite remains of the Iron Age, and later Greek and Roman buildings (it was renamed Philadelphia). Ammonite inscriptions and statues of the 9th-7th centuries BC have been found there, but David's siege has left no identified trace. David's capture of the 'royal city' (12:26-29) and its crown weighing a talent shows the wealth of the Ammonite capital.",
     [], ["wp:Rabbah of the Ammonites"])
