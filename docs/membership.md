# Membership joining: pay first, then the form

**Status (28 Nov 2026): built, not switched on.** The script is in `sheets/membership/`, and the
Join Us page has a pay button for each membership option that shows only once the option has a
payment link. Neither link is set, so nothing has changed for members yet. Connect My Club is still
how people pay until the committee decides to switch.

## Why it works this way

New members used to be able to pay without ever filling in the membership form, which is why some
members have no details on file. Helen (membership secretary) wanted the form before payment.
Matthew preferred payment first, then a welcome email and the form, with membership not complete
until the form is in. This does it Matthew's way, and answers Helen's worry like this: **every
payment becomes a row that says Pending until the form is in, and the script keeps chasing that row
by itself.** A missing form is a name on a list, not a gap somebody finds months later.

## How it works

1. **Somebody pays.** On the website's Join Us page, through a Stripe payment link. Stripe's page
   collects their name, email and phone number.
2. **A row appears on the Joining tab** of the CRR Membership List: Pending, with a reference like
   `CRR-7K2QHM`. The script checks Stripe every hour. A payment made any other way (bank transfer,
   Connect My Club) is typed in by hand: Name, Email, Membership, Amount and Paid on. The script
   gives it a reference and treats it the same from then on.
3. **A welcome email goes out** with a link to the joining form, the reference already filled in so
   the answers land on the right row.
4. **The form comes in.** The row goes to Complete. If the emergency contact number is the member's
   own number, however it's typed, the row goes to "Pending: fix emergency contact" instead and they
   are emailed to fill it in again.
5. **Unfinished forms are chased** on the days set on Joining settings (3, 7 and 14 days after
   paying, to start with), never twice in a day. After the last reminder, the row goes to "Needs
   membership secretary" and the membership email address gets a note.
6. **Helen copies completed joiners to Members** from the Membership menu. It asks first. Somebody
   already on Members (same email, or failing that the same name) has their row updated. Anyone
   else gets a new row in surname order. The Notes column says what went where, and anything left
   to do by hand, such as registering an EA member with England Athletics.

### The Joining tab's statuses

| Status | Means |
|---|---|
| Pending | Paid, form not in yet. Being chased. |
| Pending: fix emergency contact | Form in, but the emergency number was their own. Being chased. |
| Needs membership secretary | Every reminder has gone and the form still isn't in. |
| Complete | Paid and form in. Ready to copy to Members. |
| Copied to Members | Done. |
| Form in, no payment found | The form came in, but matches no payment. Check whether they paid. |

The **Problem** column says why anything is stuck: no form built yet, emails switched off, wording
still saying TODO, a missing date or email on a row typed in by hand.

## Where everything is

| Thing | Where |
|---|---|
| The script | `sheets/membership/`: `rules.gs` (the rules), `form.gs` (builds the form), `joining.gs` (everything else). Pasted into the CRR Membership List's Apps Script. |
| The rules, checked | `npm run check:membership` |
| Joining and Joining settings tabs | In the CRR Membership List, made by Set up. |
| The form's answers | A new tab in the same spreadsheet. It holds dates of birth and emergency contacts: like Members, it never leaves that file. |
| Email wording, reminder days, payment link IDs | The Joining settings tab. Change them there, not in the code. |
| The Stripe key | The script's own Script Properties, set from the menu. Never in a cell. |
| Pay buttons | `src/content/pages/join-us.md`, `payUrl` on each membership option. Editable in the CMS. |

## What it never does

- **Writes to Members by itself.** Only the menu item does, after asking.
- **Emails a member while "Send emails" is No**, or while any wording still contains TODO. The
  welcome email ships with a TODO where the welcome pack goes, so nothing can go out until somebody
  writes it.
- **Keeps payment card details.** Stripe takes the payment. The script reads only name, email,
  phone, amount, date and which link was used.
- **Puts health or emergency data anywhere public.** It stays in the membership spreadsheet.

## Setting it up

Do it first on a **test copy** of the membership list, with Stripe in test mode, so no real member
gets an email. In the copy, delete every member row and add two made-up people.

### Stripe (club account)

1. Make two **Payment Links**: club membership at £18, and club plus England Athletics at £41
   (prices as on Join Us, 28 Nov 2026).
2. On each link: turn on **collect phone number**, and set the confirmation page to a custom
   message, for example "Thank you. Check your email for the joining form: your membership is
   complete once it is in."
3. Note each link's ID. It starts `plink_` and is in the address bar on the link's page.
4. **Developers > API keys > Create restricted key**, with **Checkout Sessions: Read** and nothing
   else.

### The sheet (signed in as chardrunners@gmail.com)

1. **Extensions > Apps Script.** Add three script files named `rules`, `form` and `joining`, and
   paste each file in. If the project already has an `onOpen` function in another file, stop and
   ask: two `onOpen`s clash.
2. Reload the spreadsheet. A **Membership** menu appears.
3. **Membership > Set up.** Google asks for permission the first time (Sheets, Forms, Gmail and
   outside connections for Stripe). This makes the two tabs and the hourly check.
4. **Membership > Build the joining form.** Its links land on Joining settings. Open the form and
   read it through.
5. **Membership > Set the Stripe key.** Paste the restricted key.
6. On **Joining settings**, paste the two `plink_` IDs, fill in Paid until and Season column
   heading, and write the welcome pack where the welcome email says TODO.

### Testing it

1. Pay through a test link with Stripe's test card `4242 4242 4242 4242`, using your own email.
2. **Membership > Check payments and send emails now.** A Pending row appears, with "Waiting: Send
   emails is No" in Problem.
3. Set **Send emails** to Yes and run the check again. The welcome email arrives.
4. Fill the form in once with your own number as the emergency contact (the row should go to "fix
   emergency contact"), then again properly (Complete).
5. **Copy completed joiners to Members.** Check the new row landed in surname order.
6. Delete the test copy when you're done.

Then repeat steps 1 to 6 of "The sheet" on the real membership list, with a live key and live
links, and put the two `https://buy.stripe.com/...` links into Join Us through the CMS.

## Still to decide

These are the committee's calls, not the script's:

- **What "pending" holds back** until the form is in: kit, England Athletics registration, joining
  group runs? The welcome email should say.
- **Whether this replaces Connect My Club**, and when. Until it does, Join Us still says "Card
  through Connect My Club, or bank transfer".
- **The welcome pack wording**, the reminder days, and whether "Needs membership secretary" should
  go to Helen or the membership email.
- **Photo consent wording.** The Members tab notes that photo consent waits on the club's position.
- **Health questions.** The form asks none. The privacy page's health line depends on what the form
  asks, so add any only together with that.
- **The privacy page** needs Stripe adding as a processor before the first live payment.
- **Where a new member's row goes.** The Start here tab says both "add a new member in their place,
  not at the bottom" and "add a row at the bottom". The script uses surname order.

## Later

- **Renewal reminders** before the end of April, using the same email settings and payment links.
  Not built yet: wait until the renewal date and the Connect My Club question are settled.
