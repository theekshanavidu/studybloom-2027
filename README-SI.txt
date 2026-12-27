StudyBloom  •  A/L 2027
Theekshana  /  Ashinsha

GitHub Pages
1. ZIP එක extract කරන්න. index.html තියෙන මට්ටමේ files සහ folders එලෙසම repository එකේ Pages සඳහා තෝරන folder එකට දාන්න. සාමාන්‍යයෙන් main branch එකේ root එක භාවිත කළ හැකියි.
2. Repository Settings → Pages → Deploy from a branch යටතේ අදාළ branch එක සහ folder එක තෝරා Save කරන්න. HTML, CSS හා JS files සූදානම්. වෙනම build එකක් අවශ්‍ය නැහැ.
3. Pages link එකෙන් විවෘත කර නම තෝරන්න. index.html එක double-click කළොත් browser එක Firebase module එක අවහිර කරන්න පුළුවන්. Local test එකක් සඳහා index.html තියෙන folder එකේ python -m http.server 8000 run කර http://localhost:8000/ විවෘත කරන්න.

Firestore
• Firebase Web SDK 13.5.1 සහ project එකේ web config එක firebase/ තුළ සකස් කර තිබෙනවා. Admin key හෝ service account files GitHub එකට දාන්න එපා.
• GitHub site එක සහ දැනට publish කර ඇති StudyBloom site එක යොදාගන්නේ එකම Firestore database එක. දත්ත යන්නේ studyBloom2027/theekshana හා studyBloom2027/ashinsha documents දෙකටයි.
• නම තේරීමෙන් පමණක් යන නිසා ඕනෑම කෙනෙකුට ඒ දත්ත කියවලා වෙනස් කරන්න පුළුවන්. පෞද්ගලික තොරතුරු ඇතුළත් කරන්න එපා.
• https://console.firebase.google.com/project/theekshana-7286/firestore/databases/-default-/rules
  මේ database එක StudyBloom සඳහා පමණක් නම් Rules tab එකේ දැනට තිබෙන සියලුම documents සඳහා read හා write දෙන rule එක ඉවත් කර setup/StudyBloom-Firestore.rules ගොනුවේ අන්තර්ගතය යොදා Publish කරන්න. ගොනුව GitHub එකට දැමීමෙන් Firebase rules වෙනස් වෙන්නේ නැහැ.
• වෙනත් apps ද මෙය භාවිත කරනවා නම් ඒ apps වලට අවශ්‍ය සීමිත rules තබාගෙන StudyBloom match block එක එකතු කරන්න. සියල්ලට ඉඩ දෙන rule එක ඉතිරි වුණොත් අලුත් සීමා ක්‍රියාත්මක වෙන්නේ නැහැ.
• මේ rules දෙන්නේ profile දෙක සඳහා පමණක් get, create, update පහසුකම්. ඒ දෙකේ සටහන් වෙනත් කෙනෙකුටත් වෙනස් කරන්න පුළුවන්. නිතර backups ගන්න.

භාවිතය
• ඉහළින් නම ඔබලා Switch profile තෝරන්න. “Firestore synced” දක්වන විට එම වෙනස්කම් cloud එකට ගිහින්. අනෙක් උපාංගයේ නම → Sync now ඔබන්න. සාමාන්‍යයෙන් විවෘත පිටුව මිනිත්තුවකට වරක් අලුත් වෙනවා. එකම සටහන දෙතැනකින් එකවර වෙනස් කළොත් අවසානයට sync කළ වෙනස ඉතිරි වෙන්න පුළුවන්.
• Offline නම් browser එකේ වෙනස්කම් රඳවා ගන්නවා. එම browser එකෙන් එම නමටම ආපහු ගොස් sync කරගන්න. ඒ වන තෙක් browser data clear කරන්න එපා. “Rules blocked” නම් Firestore Rules බලන්න.
• Backup & restore වෙතින් නමකට වෙන වෙනම JSON backup ගන්න. පැරණි StudyBloom සටහන් තිබුණොත් ඒවා තිබෙන browser එකේ සහ එම වෙබ් ලිපිනයේම නම තෝරා Backup & restore යටතේ කලින් සටහන් එකතු කළ හැකියි. GitHub වෙත මාරුවෙන්න කලින් එය කරලා sync කරන්න.
• සති 31ක්, 2026 දෙසැම්බර් 28 සිට 2027 අගෝස්තු 1 දක්වා. පන්ති ඇතුළුව දිනකට පැය 12ක සැලැස්මක්. සටහන් කළ හැකි උපරිමය පැය 16ක්. විවේකය හා නින්ද අඩු නොකර සැබෑ පැය ගණන ලියන්න.
• Missed classes යටතේ පැරණි සති 16ට පන්ති 64ක් × පැය 4ක් ඇස්තමේන්තු කර තිබෙනවා. සැබෑ ගණන හා කාලය වෙනස් කළ හැකියි. පෙබරවාරි සිට Paper marks යටතේ දිනය, වේලාව සහ ලකුණු යොදන්න. මුල් සතිය Pure ලෙස සකසා තිබෙනවා. Applied වලින් ආරම්භ කළොත් ඒක වෙනස් කරන්න.
• Timer එක දැනට භාවිත කරන උපාංගයේ ඒ නමට වෙනම ක්‍රියා කරයි. වාරය ඉවර වෙලා දවසේ පැයවලට එකතු කළ පසු ඒ මිනිත්තු Firestore වෙතත් යනවා. Weekly review එකේ විෂය අනුව පැය බලන්න. අතින් පැය වෙනස් කරද්දී timer එකෙන් දාපු කාලය දෙවරක් ගණන් කරන්න එපා.
• PDF දෙක මුද්‍රණයට. සටහන් හා සජීවී ප්‍රගතිය website එකේ සහ JSON backup එකේ තිබෙනවා.
