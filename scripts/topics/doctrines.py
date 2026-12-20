"""Short overviews of major Christian doctrines, written for this app by Claude
(an AI model made by Anthropic). They aim to state what the Bible passages
say and, where Christian traditions read them differently, to say so evenly
without taking a side. Each links to the related Torrey and Nave topics.

Keep each between 80 and 260 words; build.py checks every reference and topic.
"""

DOCTRINES = [
    {
        "name": "God",
        "text": [
            "The Bible opens with God already there: \"In the beginning God created the heaven and the earth.\" "
            "He is presented as one God, the maker and ruler of everything, who is holy, just, faithful and loving, "
            "and who makes himself known by speaking and acting in history.",
            "Israel's central confession is that \"the LORD our God is one LORD.\" The New Testament keeps that "
            "confession while speaking of the Father, the Son and the Holy Spirit as each fully God. From the fourth "
            "century the great majority of churches (Catholic, Orthodox and Protestant) have summed this up as the "
            "Trinity: one God in three persons. A small number of groups read these passages differently, for "
            "example Oneness Pentecostals and Unitarians.",
        ],
        "verses": ["Genesis 1:1", "Deuteronomy 6:4", "Exodus 34:6-7", "Isaiah 6:3", "Psalm 90:2",
                   "Matthew 28:19", "John 4:24", "1 John 4:8"],
        "topics": ["torrey-god", "torrey-unity-of-god", "torrey-holiness-of-god-the", "torrey-love-of-god-the",
                   "torrey-faithfulness-of-god-the", "torrey-power-of-god-the", "nave-god"],
    },
    {
        "name": "Scripture",
        "text": [
            "The Bible describes itself as God speaking: the prophets introduce their words with \"thus saith the "
            "LORD,\" and Paul says all scripture is \"given by inspiration of God\" and useful for teaching and "
            "training. Jesus treated the Hebrew Scriptures as authoritative and said they spoke of him.",
            "Christians agree that Scripture is inspired and authoritative, but differ on some questions around it. "
            "Protestants hold that Scripture alone is the final authority (sola scriptura), while Catholic and "
            "Orthodox churches read Scripture together with the church's tradition. Catholic and Orthodox Bibles "
            "also include books Protestants call the Apocrypha or deuterocanonical books. Christians also differ on "
            "how the Bible's inerrancy should be defined.",
        ],
        "verses": ["2 Timothy 3:16-17", "2 Peter 1:20-21", "Psalm 119:105", "Isaiah 40:8", "John 5:39",
                   "Hebrews 4:12"],
        "topics": ["torrey-scriptures-the", "torrey-inspiration-of-the-holy-spirit-the", "nave-word-of-god"],
    },
    {
        "name": "Creation",
        "text": [
            "Scripture teaches that God made everything that exists, that he made it good, and that he continues to "
            "uphold it. The New Testament adds that all things were made through the Son. Creation is not divine "
            "itself, but it displays God's glory: \"The heavens declare the glory of God.\"",
            "Christians agree that God is the creator, but read Genesis 1 and 2 in several ways. Some take the days as "
            "ordinary days and the earth as young; others read them as long ages, as a literary framework, or as a "
            "temple-inauguration account, and accept the scientific age of the universe. Views on evolution and on "
            "Adam and Eve vary among faithful believers.",
        ],
        "verses": ["Genesis 1:1", "Genesis 1:31", "Psalm 19:1", "John 1:3", "Colossians 1:16-17",
                   "Hebrews 11:3", "Revelation 4:11"],
        "topics": ["torrey-creation", "nave-creation"],
    },
    {
        "name": "Humanity",
        "text": [
            "Human beings are made \"in the image of God,\" male and female, given dignity and a calling to care for "
            "the earth. This is why the Bible values every human life and forbids murder and the cursing of others.",
            "Humans are also creatures: made from the dust, dependent on God, and accountable to him. Scripture "
            "speaks of body, soul, heart and spirit; Christians differ on whether a person is best described as two "
            "parts (body and soul) or three (body, soul and spirit), but all hold that the whole person matters to "
            "God, which is why the Christian hope is the resurrection of the body.",
        ],
        "verses": ["Genesis 1:26-27", "Genesis 2:7", "Psalm 8:4-6", "Psalm 139:13-14", "Genesis 9:6",
                   "James 3:9"],
        "topics": ["torrey-man", "nave-man"],
    },
    {
        "name": "Sin and the Fall",
        "text": [
            "Genesis 3 tells how the first humans disobeyed God, and the rest of the Bible traces the results: guilt, "
            "shame, broken relationships, suffering and death. Paul says that \"all have sinned, and come short of the "
            "glory of God,\" and that sin is not only wrong acts but a power that holds people captive.",
            "Christians agree that everyone needs God's grace. They differ on how Adam's sin affects his descendants. "
            "Western churches (Catholic and Protestant) generally teach original sin, with Reformed Protestants "
            "stressing total depravity. Orthodox churches speak of inheriting mortality and a tendency to sin rather "
            "than Adam's guilt. Wesleyan and Arminian traditions add that God's prevenient grace enables everyone to "
            "respond to him.",
        ],
        "verses": ["Genesis 3:6", "Romans 3:23", "Romans 5:12", "Romans 6:23", "1 John 1:8-9", "Isaiah 59:2",
                   "Jeremiah 17:9"],
        "topics": ["torrey-sin", "torrey-fall-of-man-the", "torrey-death-spiritual", "nave-sin"],
    },
    {
        "name": "Jesus Christ",
        "text": [
            "The Gospels present Jesus of Nazareth as the promised Messiah (Christ) and the Son of God. John says "
            "\"the Word was God\" and \"the Word was made flesh.\" Jesus taught, healed, forgave sins, was crucified "
            "under Pontius Pilate, and rose from the dead.",
            "The ancient creeds (Nicaea in 325 and Chalcedon in 451) express what Catholic, Orthodox and Protestant "
            "churches hold in common: Jesus is fully God and fully human, one person in two natures. Some groups, "
            "such as Jehovah's Witnesses and Unitarians, read the texts about his divinity differently.",
        ],
        "verses": ["John 1:1", "John 1:14", "Matthew 16:16", "Colossians 2:9", "Philippians 2:5-11",
                   "Hebrews 4:15", "1 Timothy 2:5"],
        "topics": ["torrey-christ-is-god", "torrey-human-nature-of-christ-the", "torrey-titles-and-names-of-christ",
                   "torrey-christ-the-mediator", "torrey-prophecies-respecting-christ", "torrey-types-of-christ",
                   "nave-jesus-the-christ"],
    },
    {
        "name": "The Cross and Atonement",
        "text": [
            "The New Testament places Jesus' death at the centre of the gospel: \"Christ died for our sins according "
            "to the scriptures.\" It uses many pictures for what his death achieved: a sacrifice like the Passover "
            "lamb and the Day of Atonement, a ransom, redemption from slavery, reconciliation of enemies, and victory "
            "over evil powers.",
            "Christians agree that the cross brings forgiveness and reconciliation with God, but emphasise different "
            "pictures. Many Protestants stress penal substitution (Christ bearing the penalty of sin in our place). "
            "Others stress Christ's victory over sin, death and the devil, his satisfaction of God's honour, or his "
            "example of self-giving love. Most traditions see these as complementary rather than competing.",
        ],
        "verses": ["Isaiah 53:5-6", "Mark 10:45", "Romans 3:24-25", "2 Corinthians 5:21", "1 Corinthians 15:3",
                   "Colossians 2:15", "1 Peter 2:24", "Hebrews 9:12"],
        "topics": ["torrey-atonement-the", "torrey-death-of-christ-the", "torrey-redemption",
                   "torrey-reconciliation-with-god", "torrey-paschal-lamb-typical-nature-of"],
    },
    {
        "name": "The Resurrection",
        "text": [
            "All four Gospels report the empty tomb and appearances of the risen Jesus, and Paul lists witnesses, "
            "including more than five hundred at once. Paul calls the resurrection of first importance: \"if Christ "
            "be not raised, your faith is vain.\"",
            "Jesus' resurrection is presented as the first fruits of a coming general resurrection, when God will "
            "raise the dead and give his people bodies fit for eternal life. This bodily hope, rather than only the "
            "survival of the soul, is shared across Christian traditions and is confessed in the Apostles' and "
            "Nicene Creeds.",
        ],
        "verses": ["Matthew 28:5-6", "Luke 24:39", "1 Corinthians 15:3-8", "1 Corinthians 15:17",
                   "1 Corinthians 15:20", "John 11:25", "Romans 6:4", "Philippians 3:21"],
        "topics": ["torrey-resurrection-of-christ-the", "torrey-resurrection-the", "nave-resurrection"],
    },
    {
        "name": "The Holy Spirit",
        "text": [
            "The Spirit of God is present from creation, when he \"moved upon the face of the waters.\" He inspired "
            "the prophets, and Jesus promised to send the Spirit as Comforter and teacher. At Pentecost the Spirit "
            "came upon the disciples, and the New Testament describes him giving new birth, living in believers, "
            "producing the fruit of the Spirit and giving gifts for the church.",
            "Christians differ on some questions about the Spirit. Pentecostal and charismatic Christians teach that "
            "gifts such as tongues and prophecy continue today, and many speak of a baptism in the Spirit after "
            "conversion. Others (cessationists) hold that some miraculous gifts ended with the apostles. Eastern and "
            "Western churches have also long differed over whether the Spirit proceeds from the Father alone or from "
            "the Father and the Son (the filioque).",
        ],
        "verses": ["Genesis 1:2", "John 14:26", "John 16:13", "Acts 2:4", "Romans 8:16", "Galatians 5:22-23",
                   "1 Corinthians 12:4-7"],
        "topics": ["torrey-holy-spirit-the-is-god", "torrey-holy-spirit-the-personality-of",
                   "torrey-holy-spirit-the-comforter-the", "torrey-gift-of-the-holy-spirit-the",
                   "torrey-indwelling-of-the-holy-spirit-the", "torrey-miraculous-gifts-of-the-holy-spirit",
                   "torrey-baptism-with-the-holy-spirit", "nave-holy-spirit"],
    },
    {
        "name": "Grace",
        "text": [
            "Grace is God's undeserved kindness. The Old Testament speaks of the LORD as \"merciful and gracious,\" "
            "and the New Testament sees that grace come in Jesus: \"grace and truth came by Jesus Christ.\" Paul "
            "insists that salvation is \"by grace ... through faith; and that not of yourselves: it is the gift of "
            "God.\"",
            "Every Christian tradition teaches that salvation depends on God's grace. They differ on how grace works "
            "with human response. Reformed Protestants teach that grace is effectual for the elect. Arminian and "
            "Wesleyan Christians teach that grace enables everyone to respond but can be resisted. Catholic and "
            "Orthodox teaching speaks of grace given through the sacraments and cooperating with human freedom.",
        ],
        "verses": ["Exodus 34:6", "John 1:14", "John 1:17", "Ephesians 2:8-9", "Romans 5:20", "Titus 2:11",
                   "2 Corinthians 12:9"],
        "topics": ["torrey-grace", "torrey-favour-of-god-the", "torrey-mercy-of-god-the", "nave-grace-of-god"],
    },
    {
        "name": "Faith",
        "text": [
            "Faith in the Bible is trust in God and his promises. Abraham \"believed in the LORD; and he counted it to "
            "him for righteousness,\" and Hebrews 11 defines faith as \"the substance of things hoped for, the "
            "evidence of things not seen.\" In the Gospels faith is trusting Jesus, and James adds that real faith "
            "shows itself in action.",
            "Christians agree that faith is necessary and is itself a work of God's grace. They differ on how faith "
            "relates to works and sacraments in salvation (see Justification), and on whether faith, once given, can "
            "be lost.",
        ],
        "verses": ["Genesis 15:6", "Habakkuk 2:4", "Hebrews 11:1", "Hebrews 11:6", "Romans 10:17", "James 2:17",
                   "Mark 11:22"],
        "topics": ["torrey-faith", "torrey-unbelief", "nave-faith"],
    },
    {
        "name": "Salvation and Justification",
        "text": [
            "Salvation in the Bible is rescue: from enemies, from sin, from death, and finally into God's kingdom. "
            "Paul speaks of being \"justified\" (declared righteous before God) \"by faith without the deeds of the "
            "law,\" through Christ.",
            "How justification works was a central question of the Reformation. Protestants teach justification by "
            "faith alone: God counts believers righteous because of Christ's righteousness. Catholic teaching holds "
            "that justification is by grace, received in baptism and growing through faith working in love. Orthodox "
            "Christians usually describe salvation as theosis, a lifelong sharing in God's life. Since the 1999 Joint "
            "Declaration, Catholics and Lutherans state a shared basic understanding, while differences remain.",
        ],
        "verses": ["Romans 3:28", "Romans 5:1", "Galatians 2:16", "Ephesians 2:8-9", "Titus 3:5", "James 2:24",
                   "Acts 4:12", "Romans 10:9"],
        "topics": ["torrey-salvation", "torrey-justification-before-god", "torrey-righteousness-imputed",
                   "torrey-new-birth-the", "torrey-pardon", "nave-salvation"],
    },
    {
        "name": "Repentance",
        "text": [
            "Repentance means turning: a change of mind and direction away from sin and toward God. The prophets call "
            "Israel to \"turn ye, turn ye from your evil ways,\" John the Baptist and Jesus begin their preaching with "
            "\"repent,\" and Peter's first sermon ends with the same call.",
            "Repentance in Scripture includes sorrow for sin, confession, and a changed life, and it is met by God's "
            "forgiveness. Traditions differ on its outward forms: Catholic and Orthodox churches have the sacrament "
            "of confession (reconciliation) with a priest, while Protestants generally confess directly to God and to "
            "one another.",
        ],
        "verses": ["Ezekiel 33:11", "Matthew 4:17", "Luke 15:7", "Acts 2:38", "Acts 3:19", "2 Corinthians 7:10",
                   "1 John 1:9"],
        "topics": ["torrey-repentance", "torrey-conversion", "torrey-confession-of-sin", "nave-repentance"],
    },
    {
        "name": "Holiness and Sanctification",
        "text": [
            "God is holy, and he calls his people to be holy: \"Be ye holy; for I am holy.\" Sanctification is the "
            "process by which God makes believers more like Christ, through his Spirit, his word, prayer, the "
            "fellowship of the church, and the trials of life.",
            "Christians agree that holiness matters, but describe its growth differently. Wesleyan and Holiness "
            "churches teach the possibility of entire sanctification (Christian perfection in love) in this life. "
            "Reformed and Lutheran Protestants stress that believers remain sinners while growing. Catholic and "
            "Orthodox traditions speak of growth in grace and union with God through the sacraments and the "
            "spiritual life.",
        ],
        "verses": ["Leviticus 11:44", "1 Peter 1:15-16", "1 Thessalonians 4:3", "Romans 12:1-2",
                   "2 Corinthians 3:18", "Hebrews 12:14", "Philippians 2:12-13"],
        "topics": ["torrey-sanctification", "torrey-holiness", "torrey-perfection", "nave-sanctification"],
    },
    {
        "name": "Prayer",
        "text": [
            "Prayer runs through the whole Bible: Abraham pleading for Sodom, Hannah weeping at Shiloh, the Psalms, "
            "Daniel praying three times a day, and Jesus withdrawing to pray. Jesus taught his disciples the Lord's "
            "Prayer and promised that God hears his children.",
            "Scripture includes praise, thanksgiving, confession, lament and requests for others, and invites "
            "believers to \"pray without ceasing.\" Traditions differ in style, from set liturgical prayers to "
            "spontaneous prayer, and on whether to ask departed saints to pray for us, which Catholic and Orthodox "
            "Christians practise and Protestants generally do not.",
        ],
        "verses": ["Matthew 6:9-13", "Philippians 4:6", "1 Thessalonians 5:17", "James 5:16", "Psalm 145:18",
                   "Luke 18:1", "Romans 8:26"],
        "topics": ["torrey-prayer", "torrey-prayer-answers-to", "torrey-prayer-intercessory",
                   "torrey-prayer-private", "torrey-thanksgiving", "torrey-praise", "nave-prayer"],
    },
    {
        "name": "The Church",
        "text": [
            "The church is the people God gathers in Christ: the body of Christ, the bride of Christ, the household of "
            "God, and a temple built of living stones. The first believers \"continued stedfastly in the apostles' "
            "doctrine and fellowship, and in breaking of bread, and in prayers.\"",
            "Christians agree the church is one, holy, catholic (universal) and apostolic, as the Nicene Creed says, "
            "but understand that unity differently. Catholics see it in communion with the bishop of Rome; Orthodox "
            "in the communion of their bishops and traditions; Protestants in shared faith in the gospel across many "
            "denominations. Church government also differs: bishops, elders, or congregations.",
        ],
        "verses": ["Matthew 16:18", "Acts 2:42", "1 Corinthians 12:27", "Ephesians 4:4-6", "Ephesians 5:25",
                   "1 Peter 2:5", "Hebrews 10:24-25"],
        "topics": ["torrey-church-the", "torrey-communion-of-saints", "torrey-titles-and-names-of-the-church",
                   "torrey-ministers", "torrey-discipline-of-the-church", "nave-church"],
    },
    {
        "name": "Baptism",
        "text": [
            "Jesus was baptised by John in the Jordan, and he sent his disciples to make disciples of all nations, "
            "\"baptizing them in the name of the Father, and of the Son, and of the Holy Ghost.\" In Acts, people who "
            "believed the gospel were baptised, and Paul links baptism with dying and rising with Christ.",
            "Christians differ on who should be baptised and what baptism does. Catholic, Orthodox, Lutheran, "
            "Anglican, Methodist and Reformed churches baptise infants of believers as well as adult converts; "
            "Baptists, Pentecostals and many others baptise only those who profess faith, usually by immersion. Some "
            "see baptism as a means of grace that brings new birth; others as a public sign of a faith already "
            "received.",
        ],
        "verses": ["Matthew 3:16", "Matthew 28:19", "Acts 2:38", "Acts 8:36-38", "Romans 6:3-4",
                   "Galatians 3:27", "1 Peter 3:21"],
        "topics": ["torrey-baptism", "nave-baptism"],
    },
    {
        "name": "The Lord's Supper",
        "text": [
            "On the night he was betrayed, Jesus took bread and the cup at the Passover meal and said, \"This is my "
            "body ... this is my blood of the new testament,\" and told his disciples to do this in remembrance of "
            "him. The early church broke bread together regularly, and Paul warns against taking it unworthily.",
            "Christians call it the Eucharist, Holy Communion or the Lord's Supper, and understand it differently. "
            "Catholics teach transubstantiation; Orthodox affirm a real change while avoiding that term; Lutherans "
            "teach Christ's real presence in, with and under the bread and wine; Reformed Christians speak of a real "
            "spiritual presence; and many Baptists and others see it mainly as a memorial.",
        ],
        "verses": ["Matthew 26:26-28", "Luke 22:19-20", "John 6:53-56", "Acts 2:42", "1 Corinthians 10:16",
                   "1 Corinthians 11:23-29"],
        "topics": ["torrey-communion-of-the-lord-s-supper", "torrey-feast-of-the-passover-the"],
    },
    {
        "name": "Love",
        "text": [
            "\"God is love,\" says John, and the Bible's story is driven by that love: \"God so loved the world, that "
            "he gave his only begotten Son.\" Jesus summed up the law in two commandments: love God with all your "
            "heart, soul and mind, and love your neighbour as yourself.",
            "The New Testament makes love the mark of Jesus' disciples, extends it to enemies, and describes it in "
            "1 Corinthians 13 as patient, kind and enduring. Christians across traditions agree on this centre, "
            "though they apply it differently to questions of justice, war and public life.",
        ],
        "verses": ["1 John 4:8", "John 3:16", "Matthew 22:37-39", "John 13:34-35", "Matthew 5:44",
                   "1 Corinthians 13:4-7", "Romans 5:8"],
        "topics": ["torrey-love-of-god-the", "torrey-love-to-god", "torrey-love-to-man", "torrey-love-of-christ-the",
                   "torrey-charity", "nave-love"],
    },
    {
        "name": "The Return of Christ and the Last Things",
        "text": [
            "The New Testament looks forward to Jesus coming again in glory, the resurrection of the dead, the final "
            "judgment, and a new heaven and a new earth where God will \"wipe away all tears.\" Believers are told to "
            "watch, to be ready, and to take comfort in this hope.",
            "All historic creeds confess that Christ \"shall come again ... to judge the quick and the dead.\" "
            "Christians differ widely on the details. Premillennialists expect Christ to return before a thousand-"
            "year reign; amillennialists read the thousand years symbolically as the present age; postmillennialists "
            "expect the gospel to transform the world before his return. Views on the rapture and the tribulation "
            "also differ, and Jesus said no one knows the day or the hour.",
        ],
        "verses": ["Matthew 24:36", "Acts 1:11", "1 Thessalonians 4:16-17", "2 Peter 3:13", "Revelation 20:4",
                   "Revelation 21:4", "John 14:3"],
        "topics": ["torrey-second-coming-of-christ-the", "torrey-judgment-the", "torrey-resurrection-the",
                   "torrey-antichrist", "nave-millennium"],
    },
    {
        "name": "Heaven, Hell and Eternal Life",
        "text": [
            "Jesus promised eternal life to those who believe in him, describing it as knowing God. He also warned of "
            "judgment, using strong images such as outer darkness and unquenchable fire. Revelation ends with God "
            "dwelling with his people in the new creation.",
            "Most Christians through history have taught everlasting conscious punishment for the finally impenitent. "
            "Some evangelicals hold conditional immortality (the wicked finally perish), and some hope that all will "
            "ultimately be saved. Catholic teaching includes purgatory as a final purification for those who die in "
            "God's grace; Protestants generally reject it, and Orthodox Christians pray for the departed without "
            "defining purgatory.",
        ],
        "verses": ["John 3:16", "John 17:3", "Matthew 25:46", "John 14:2", "Romans 6:23", "Revelation 21:3-4",
                   "Revelation 20:15", "2 Corinthians 5:8"],
        "topics": ["torrey-heaven", "torrey-hell", "torrey-life-eternal", "torrey-death-eternal",
                   "torrey-punishment-of-the-wicked-the", "torrey-reward-of-saints-the"],
    },
    {
        "name": "Angels and Spiritual Powers",
        "text": [
            "Scripture speaks of angels as created spirits who worship God and serve him as messengers and protectors: "
            "Gabriel announces the births of John and Jesus, and Hebrews calls angels \"ministering spirits.\" It also "
            "speaks of Satan, the adversary and tempter, and of evil spirits opposed to God.",
            "The New Testament presents Jesus as having authority over demons and as defeating the devil through the "
            "cross. Christians agree that believers need not fear these powers, but differ on how much attention to "
            "give them, and on practices such as deliverance ministry.",
        ],
        "verses": ["Psalm 103:20", "Luke 1:26", "Hebrews 1:14", "Matthew 4:1", "1 Peter 5:8", "Ephesians 6:12",
                   "Colossians 2:15", "James 4:7"],
        "topics": ["torrey-angels", "torrey-devil-the", "torrey-titles-and-names-of-the-devil", "nave-angel-a-spirit"],
    },
]
