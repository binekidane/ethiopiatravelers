// merchant-am.js — Amharic (አማርኛ) wording for the artisan dashboard (merchant.html).
//
// How it works: each line is  'English text': 'Amharic text'.
// The English text must match the page exactly; anything missing here simply stays in English.
// {name} parts are filled in by the page (a number, a phone number, a product name...),
// so keep them in the Amharic text too. <strong> and <em> make words bold or slanted.
// To fix a translation, change only the Amharic text on the right.

const MERCHANT_AM = {
  // ----- Header and login gate -----
  'Visit the Shop': 'ሱቁን ይጎብኙ',
  'Change Password': 'የይለፍ ቃል ይቀይሩ',
  'Merchants Only': 'ለእጅ ባለሙያዎች ብቻ',
  'Log in with your merchant account to manage your products.': 'ምርቶችዎን ለማስተዳደር በእጅ ባለሙያ መለያዎ ይግቡ።',
  'Log In': 'ይግቡ',
  'New here?': 'አዲስ ነዎት?',
  'Register as a merchant': 'እንደ እጅ ባለሙያ ይመዝገቡ',
  'This page is for merchant accounts. Your account is not a merchant account.': 'ይህ ገጽ ለእጅ ባለሙያ መለያዎች ነው። የእርስዎ መለያ የእጅ ባለሙያ መለያ አይደለም።',
  'Your session has expired. Please log in again.': 'የመግቢያ ጊዜዎ አልፏል። እባክዎ እንደገና ይግቡ።',
  // account menu (top right)
  'My Shop': 'የእኔ ሱቅ',
  'Account & Password': 'መለያ እና የይለፍ ቃል',
  'Log Out': 'ውጣ',
  'Merchant': 'የእጅ ባለሙያ',

  // ----- Top of the dashboard -----
  'Add your products and photos. Our team reviews every product before it appears in the shop.': 'ምርቶችዎንና ፎቶዎቻቸውን ያክሉ። እያንዳንዱ ምርት በሱቁ ላይ ከመታየቱ በፊት ቡድናችን ይገመግመዋል።',
  '✓ Verified merchant': '✓ የተረጋገጠ የእጅ ባለሙያ',
  'Your approved products are visible to everyone in the shop.': 'የጸደቁ ምርቶችዎ በሱቁ ላይ ለሁሉም ይታያሉ።',
  'Your application was not approved': 'ማመልከቻዎ አልጸደቀም',
  'Please contact us for details.': 'ለዝርዝሩ እባክዎ ያግኙን።',
  "You can't add or change products right now.": 'አሁን ምርቶችን መጨመርም ሆነ መቀየር አይችሉም።',
  'Waiting for verification': 'ማረጋገጫ በመጠባበቅ ላይ',
  'Our team is checking your shop.': 'ቡድናችን ሱቅዎን እያጣራ ነው።',
  'First confirm your phone number below, then our team will check your shop.': 'መጀመሪያ ከታች ስልክ ቁጥርዎን ያረጋግጡ፤ ከዚያ ቡድናችን ሱቅዎን ያጣራል።',
  'You can already add products — they will go live once you are verified and each product is approved.': 'አሁንም ምርቶችን መጨመር ይችላሉ — እርስዎ ሲረጋገጡና እያንዳንዱ ምርት ሲጸድቅ በሱቁ ላይ ይታያሉ።',

  // ----- Phone confirmation box -----
  'Confirm your phone number': 'ስልክ ቁጥርዎን ያረጋግጡ',
  "We'll text a 6-digit code to confirm your number is real.": 'ቁጥርዎ ትክክለኛ መሆኑን ለማረጋገጥ ባለ 6 አሃዝ ኮድ በአጭር መልዕክት እንልካለን።',
  'We texted a 6-digit code to <strong>{phone}</strong>. Enter it below to confirm the number is yours. Wrong number? Fix it in <em>Shop Details</em>.': 'ባለ 6 አሃዝ ኮድ ወደ <strong>{phone}</strong> ልከናል። ቁጥሩ የእርስዎ መሆኑን ለማረጋገጥ ከታች ያስገቡት። ቁጥሩ ስህተት ነው? በ<em>የሱቅ መረጃ</em> ውስጥ ያስተካክሉት።',
  'Add your mobile number in <em>Shop Details</em>, then we will text you a code.': 'በ<em>የሱቅ መረጃ</em> ውስጥ የሞባይል ቁጥርዎን ያክሉ፤ ከዚያ ኮድ እንልክልዎታለን።',
  '6-digit code': 'ባለ 6 አሃዝ ኮድ',
  'Confirm': 'አረጋግጥ',
  'Send code': 'ኮድ ላክ',
  'Send code again': 'ኮዱን እንደገና ላክ',
  'Send again in {n}s': 'በ{n} ሰከንድ እንደገና ይላኩ',
  'Code sent — check your text messages.': 'ኮዱ ተልኳል — የአጭር መልዕክቶችዎን ይመልከቱ።',
  'Please enter the 6-digit code.': 'እባክዎ ባለ 6 አሃዝ ኮዱን ያስገቡ።',
  'Phone number confirmed ✓': 'ስልክ ቁጥሩ ተረጋግጧል ✓',

  // ----- Tabs -----
  'My Products': 'የእኔ ምርቶች',
  'Orders': 'ትዕዛዞች',
  'Shop Details': 'የሱቅ መረጃ',

  // ----- My products -----
  'My products': 'የእኔ ምርቶች',
  '+ Add Product': '+ ምርት ይጨምሩ',
  'Search my products…': 'ምርቶቼን ይፈልጉ…',
  'You have no products yet — click "+ Add Product".': 'እስካሁን ምንም ምርት የለዎትም — "+ ምርት ይጨምሩ" የሚለውን ይጫኑ።',
  'Review status': 'የግምገማ ሁኔታ',
  'All statuses': 'ሁሉም ሁኔታዎች',
  'In review': 'በግምገማ ላይ',
  'Approved': 'ጸድቋል',
  'Rejected': 'ውድቅ ተደርጓል',
  'Photo': 'ፎቶ',
  'Product': 'ምርት',
  'Price': 'ዋጋ',
  'Stock': 'ክምችት',
  'in stock': 'አለ',
  'sold out': 'አልቋል',
  'Review': 'ግምገማ',
  'Reason: {reason}': 'ምክንያት፦ {reason}',
  'Edit the product to send it for review again.': 'እንደገና ለግምገማ ለመላክ ምርቱን ያስተካክሉ።',
  'In shop?': 'በሱቁ ላይ?',
  'Live': 'በሱቁ ላይ አለ',
  'Hidden until you are verified': 'እስኪረጋገጡ ድረስ ተደብቋል',
  'Hidden: sold out — add stock to bring it back': 'ተደብቋል፦ አልቋል — ለመመለስ ክምችት ይጨምሩ',
  'Not yet': 'ገና ነው',
  'Added': 'የተጨመረበት ቀን',
  'Stock must be a whole number, 0 or more.': 'ክምችቱ 0 ወይም ከዚያ በላይ ሙሉ ቁጥር መሆን አለበት።',
  'Stock updated': 'ክምችቱ ተስተካክሏል',
  'Marked sold out — hidden from the shop': 'እንዳለቀ ተመዝግቧል — ከሱቁ ተደብቋል',
  'Photos are shown in a 4:3 frame: your <strong>whole picture is always visible</strong> — never stretched or cut off. For the neatest result, photograph the product centred on a plain background.': 'ፎቶዎች በ4:3 ፍሬም ይታያሉ፤ <strong>ሙሉ ፎቶዎ ሁልጊዜ ይታያል</strong> — አይለጠጥም፣ አይቆረጥምም። ለተሻለ ውጤት ምርቱን በቀላል ዳራ ላይ መሃል አድርገው ፎቶ ያንሱ።',
  'A product goes live once <strong>you are verified</strong> and <strong>it is approved</strong>. If you change a product\'s title, price, photo or text, it is reviewed again. Switching "in stock" on or off does not need a new review.': 'አንድ ምርት በሱቁ ላይ የሚታየው <strong>እርስዎ ሲረጋገጡ</strong> እና <strong>ምርቱ ሲጸድቅ</strong> ነው። የምርቱን ስም፣ ዋጋ፣ ፎቶ ወይም ጽሑፍ ከቀየሩ እንደገና ይገመገማል። የክምችት ብዛትን መቀየር አዲስ ግምገማ አያስፈልገውም።',

  // ----- Add / edit product form -----
  'Product name': 'የምርቱ ስም',
  'Category': 'ምድብ',
  'Choose a category…': 'ምድብ ይምረጡ…',
  'No categories yet — ask the shop admin': 'እስካሁን ምድብ የለም — የሱቁን አስተዳዳሪ ይጠይቁ',
  'Categories are set by the shop admin. Choose the one that fits your product.': 'ምድቦቹን የሚያዘጋጀው የሱቁ አስተዳዳሪ ነው። ለምርትዎ የሚስማማውን ይምረጡ።',
  'Made in (e.g. Harar)': 'የተሠራበት ቦታ (ለምሳሌ ሐረር)',
  'Era or style (optional, e.g. Traditional, Handmade 2025)': 'ዘመን ወይም ዓይነት (አማራጭ፣ ለምሳሌ ባህላዊ፣ በእጅ የተሠራ 2025)',
  'Price (Ethiopian birr, Br)': 'ዋጋ (በኢትዮጵያ ብር)',
  'How many do you have in stock?': 'በክምችት ስንት አለዎት?',
  'When you sell out, set this to 0 — the product leaves the shop until you add more stock.': 'ሲያልቅብዎ ይህን 0 ያድርጉት — ተጨማሪ እስኪያስገቡ ድረስ ምርቱ ከሱቁ ይወርዳል።',
  'Description': 'መግለጫ',
  'Materials, size, how it is made, the story behind it.': 'ጥሬ እቃዎቹ፣ መጠኑ፣ እንዴት እንደተሠራ እና ከጀርባው ያለው ታሪክ።',
  'Add {label}': '{label} ይጨምሩ',
  'Edit {label}': '{label} ያስተካክሉ',
  '{label} added': '{label} ተጨምሯል',
  '{label} updated': '{label} ተስተካክሏል',
  'Cancel': 'ይቅር',
  'Save Changes': 'ለውጦቹን አስቀምጥ',
  'Saving…': 'በማስቀመጥ ላይ…',
  'Edit': 'አስተካክል',
  'Delete': 'ሰርዝ',
  "Delete {what}? This can't be undone.": '{what} ይሰረዝ? ይህ ሊመለስ አይችልም።',
  'Deleted': 'ተሰርዟል',
  'Nothing to choose from yet.': 'እስካሁን የሚመረጥ ነገር የለም።',

  // photos inside the form
  'Photos': 'ፎቶዎች',
  'Drag photos here, or use the button below.': 'ፎቶዎችን እዚህ ይጎትቱ ወይም ከታች ያለውን ቁልፍ ይጠቀሙ።',
  '+ Choose photos': '+ ፎቶዎችን ይምረጡ',
  'Select several photos at once — hold Ctrl (or Shift) in the file window to pick many. The first photo is the <strong>cover</strong> shown in the shop; shoppers can slide through the rest. Use ★ to choose the cover and the arrows to reorder.': 'ብዙ ፎቶዎችን በአንድ ጊዜ መምረጥ ይችላሉ። የመጀመሪያው ፎቶ በሱቁ ላይ የሚታየው <strong>ዋና ፎቶ</strong> ነው፤ ገዢዎች ሌሎቹን በማንሸራተት ያያሉ። ዋናውን ፎቶ ለመምረጥ ★ን፣ ቅደም ተከተሉን ለመቀየር ቀስቶቹን ይጠቀሙ።',
  '★ Cover': '★ ዋና ፎቶ',
  'Make this the cover photo': 'ይህን ዋና ፎቶ አድርግ',
  'A tour can have at most {n} photos and videos.': 'ቢበዛ {n} ፎቶዎች ማስገባት ይቻላል።',
  '"{name}" is too large (maximum 8 MB).': '"{name}" በጣም ትልቅ ነው (ቢበዛ 8 MB)።',
  '"{name}" is not a supported photo (JPG, PNG, WEBP, GIF) or video (MP4, WEBM).': '"{name}" የሚደገፍ ፎቶ (JPG, PNG, WEBP, GIF) አይደለም።',
  'Uploading {n} of {m}…': 'ከ{m} ውስጥ {n}ኛውን በመጫን ላይ…',

  // tables
  'No photo': 'ፎቶ የለም',
  'Search…': 'ይፈልጉ…',
  'No matches for your search or filters.': 'ከፍለጋዎ ወይም ከማጣሪያዎ ጋር የሚዛመድ የለም።',
  'Nothing here yet.': 'እዚህ እስካሁን ምንም የለም።',
  'Showing {a} of {b}': 'ከ{b} ውስጥ {a} ይታያሉ',

  // ----- Orders -----
  'Orders to deliver': 'የሚደርሱ ትዕዛዞች',
  "Orders appear here once the customer's payment has been confirmed by our team. Contact the customer on the phone number shown and deliver to the address. Only your own items are listed.": 'ቡድናችን የደንበኛውን ክፍያ ካረጋገጠ በኋላ ትዕዛዞች እዚህ ይታያሉ። በተሰጠው ስልክ ቁጥር ደንበኛውን ያግኙና ወደ አድራሻው ያድርሱ። የእርስዎ እቃዎች ብቻ ናቸው የሚታዩት።',
  'Paid — please deliver': 'ተከፍሏል — እባክዎ ያድርሱ',
  'Shipped': 'ተልኳል',
  'Delivered': 'ደርሷል',
  'Your items total:': 'የእርስዎ እቃዎች ድምር፦',
  'Note:': 'ማስታወሻ፦',
  'No paid orders yet.': 'እስካሁን የተከፈለ ትዕዛዝ የለም።',

  // ----- Shop details -----
  'Shop / Business Name': 'የሱቅ / የንግድ ስም',
  'Changing the name asks our team to verify your shop again.': 'ስሙን ከቀየሩ ቡድናችን ሱቅዎን እንደገና ያረጋግጣል።',
  'Town or Region': 'ከተማ ወይም ክልል',
  'Phone': 'ስልክ',
  'Changing your number means confirming the new one by text, and asks our team to verify your shop again.': 'ቁጥርዎን ከቀየሩ አዲሱን በአጭር መልዕክት ማረጋገጥ ያስፈልጋል፤ ቡድናችንም ሱቅዎን እንደገና ያረጋግጣል።',
  'About your craft': 'ስለ ሙያዎ',
  'Save Details': 'መረጃውን አስቀምጥ',
  'Changing your shop name or phone number removes your verified badge until our team checks it again, and your products are hidden meanwhile. Continue?': 'የሱቅ ስምዎን ወይም ስልክ ቁጥርዎን ከቀየሩ ቡድናችን እንደገና እስኪያጣራ ድረስ የማረጋገጫ ምልክትዎ ይነሳል፤ እስከዚያም ምርቶችዎ ይደበቃሉ። ይቀጥሉ?',
  'Saved — your shop will be verified again': 'ተቀምጧል — ሱቅዎ እንደገና ይረጋገጣል',
  'Details saved': 'መረጃው ተቀምጧል'
};
