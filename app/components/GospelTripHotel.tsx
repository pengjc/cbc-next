export const gospelTripHotels = {
  Wilmington: {
    name: "Holiday Inn Express & Suites Wilmington–University Center",
    address: "160 Van Campen Blvd., Wilmington, NC 28403",
    rate: "$99 per room",
    roomType: "Two queen beds",
    checkIn: "3 PM",
    phone: "910-392-3227",
    groupCode: "ILY",
    bookingUrl: "https://www.ihg.com/redirect?path=rates&brandCode=EX&regionCode=1&localeCode=en&checkInMonthYear=002027&checkInDate=17&checkOutDate=18&checkOutMonthYear=002027&hotelCode=ILMUC&GPC=ILY&numberOfAdults=1&numberOfRooms=1&adjustMonth=false&showApp=true&monthIndex=00",
    bookingLabel: "Book at IHG",
    bookingNote: "Rooms are subject to availability.",
  },
  Charleston: {
    name: "Embassy Suites by Hilton Charleston Historic District",
    address: "337 Meeting Street, Charleston, SC 29403",
    rate: "$159 per suite",
    roomType: "One king bed or two double beds",
    checkIn: "4 PM",
    phone: "843-723-6900",
    groupCode: "90W",
    bookingUrl: "https://www.hilton.com/en/attend-my-event/chseses-90w-38f72e06-eefd-4073-a70f-c3dbb9b5c51d/",
    bookingLabel: "Book at Hilton",
    bookingNote: "Book by December 30, 2026, for the group rate, subject to availability.",
  },
} as const;

export function GospelTripHotelDetails({ city, showPhoneBooking = false }: {
  city: keyof typeof gospelTripHotels;
  showPhoneBooking?: boolean;
}) {
  const hotel = gospelTripHotels[city];
  return (
    <>
      <p><strong>{hotel.name}</strong><br />{hotel.address}</p>
      <p>
        <strong>{hotel.rate} for the night of January 17, 2027</strong>, plus applicable taxes and fees.
        {" "}{hotel.roomType}. Complimentary breakfast included.
      </p>
      <p>Check-in on January 17 at {hotel.checkIn}. Checkout on January 18 by 11 AM.</p>
      <p>{hotel.bookingNote}</p>
      {showPhoneBooking && <p>
        To reserve by phone, call <a className="hotel-phone" href={`tel:+1${hotel.phone.replaceAll("-", "")}`}>{hotel.phone}</a>
        {" "}and request group code <strong>{hotel.groupCode}</strong>.
      </p>}
    </>
  );
}
