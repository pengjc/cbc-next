export const hiltonGroupBookingUrl = "https://www.hilton.com/en/attend-my-event/church-of-columbia-27/";
const hotelBookingDeadline = "January 10, 2027";

export function ConferenceHotelDeadline() {
  return (
    <p className="hotel-deadline-notice">
      The Ellie hotel booking deadline has been extended to <strong>{hotelBookingDeadline}</strong>.
    </p>
  );
}

export function ConferenceHotelRate({ showPhoneBooking = false }: { showPhoneBooking?: boolean }) {
  return (
    <>
      <p>
        <strong>Conference rate at The Ellie: $120 per room per night</strong> for January 15–17, 2027.
        The rate includes the $11 nightly resort charge. Taxes and government charges are extra.
        The group-rate booking deadline has been extended to <strong>{hotelBookingDeadline}</strong>.
      </p>
      <p className="mt-3">
        Hilton defaults to a two-night stay (January 15–17). To book just one night, select
        {" "}<strong>Book a Room</strong> on Hilton’s booking page, then click <strong>Edit Stay</strong>
        {" "}in the upper-right corner to change your check-in and checkout dates.
        You can book January 15–16 or January 16–17.
      </p>
      {showPhoneBooking && <p className="mt-3">
        To reserve by phone, call <a className="font-semibold underline" href="tel:+18433157100">843-315-7100</a>
        {" "}and request group code <strong>917</strong>.
      </p>}
    </>
  );
}
