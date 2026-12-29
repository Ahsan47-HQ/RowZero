from django.urls import path
from .views import *
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

urlpatterns = [
    path("register/", register_user),
    path("login/", TokenObtainPairView.as_view(), name="token_obtain_pair"),
    path("token/refresh/", TokenRefreshView.as_view(), name="token_refresh"),
    path("logout/", logout_user),
    path("user/details/", user_details),
    path("password/change/", change_password),
    path("customer/", CustomerView.as_view(),name="customer_view"),
    path("organizers/", OrganizerAccountCreateView.as_view()),
    path("organizers/<int:pk>/", OrganizerAccountDetailsView.as_view()),
    path("organizers/<int:pk>/memberships/invite/", OrganizerMembershipInviteView.as_view()),
    path("organizers/<int:pk>/memberships/accept/", OrganizerMembershipAcceptView.as_view()),
    path("organizer-memberships/me/", MyOrganizerMemberShipsView.as_view()),
    path("organizers/<int:pk>/memberships/<int:membership_id>/promote/", OrganizerMembershipPromoteView.as_view()),
    path("organizers/<int:pk>/applications/", OrganizerApplicationView.as_view())
]