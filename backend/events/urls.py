from .views import *
from django.urls import path

urlpatterns = [
    path("organizers/<int:pk>/events/", OrganizerEventCreateRetrieveView.as_view()),
    path("public/events/", PublicEventListingView.as_view()),
    path("public/events/<int:eid>/", PublicEventDetailView.as_view()),
    path("organizers/<int:pk>/events/<int:eid>/", OrganizerEventRetrieveUpdateView.as_view()),
    path("organizers/<int:pk>/events/<int:eid>/publish/", OrganizerEventTransitionView.as_view(), kwargs={"target_status": Event.Status.Published}),
    path("organizers/<int:pk>/events/<int:eid>/cancel/", OrganizerEventTransitionView.as_view(), kwargs={"target_status": Event.Status.Cancelled}),
    path("organizers/<int:pk>/events/<int:eid>/seats/", SeatSetupView.as_view()),
    path("public/events/<int:eid>/seats/", PublicSeatAvailabilityView.as_view())
]