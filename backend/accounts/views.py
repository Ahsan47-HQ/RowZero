from .models import *
from django.shortcuts import render
from rest_framework.decorators import api_view, permission_classes
from rest_framework.views import APIView
from rest_framework.permissions import AllowAny
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework.response import Response
from rest_framework import status
from .serializers import *
from django.shortcuts import get_object_or_404
from django.db import transaction, IntegrityError
from django.contrib.auth import get_user_model
from rest_framework.exceptions import PermissionDenied

# Create your views here.

@api_view(["POST"])
@permission_classes([AllowAny])
def register_user(request):
    ser = UserSerializer(data=request.data)
    ser.is_valid(raise_exception=True)
    ser.save()
    return Response(
        data=ser.data,
        status=status.HTTP_201_CREATED
    )

# login (using USERNAME_FIELD = email) and refresh views are already provided by Simple JWT
# Access token - (default lifetime - 5 times) - used to access protected endpoints - new access tokens are acquired as and when required using Refresh tokens - works even after logout till its short expiry

# Refresh token - (default lifetime - 1 day) - used to refresh access tokens - blacklisted immediately at logout - user is asked to login at the end of every period (here, 1 day)

@api_view(["POST"])
@permission_classes([AllowAny]) # anyone can access it - authorization aspect
def logout_user(request):
    refresh = request.data.get("refresh") # refresh token must be supplied at logout
    if not refresh:
        return Response(
            data={"detail": "Refresh token is required"},
            status=status.HTTP_400_BAD_REQUEST
        )

    try:
        RefreshToken(refresh).blacklist()
    except TokenError:
        return Response(
            data={"detail": "Invalid or expired refresh token"},
            status=status.HTTP_400_BAD_REQUEST
        )

    return Response(
        data={"detail": "Successfully logged out"},
        status=status.HTTP_200_OK
    )

@api_view(["GET","PATCH"])
def user_details(request):
    if request.method == "GET":
        ser = UserSerializer(request.user)
        return Response(
            data=ser.data,
            status=status.HTTP_200_OK
        )

    # else part - PATCH method
    ser = UserDetailsUpdateSerializer(
        request.user,
        data=request.data,
        partial=True
    )
    ser.is_valid(raise_exception=True)
    ser.save()
    return Response(
        data=ser.data,
        status=status.HTTP_200_OK
    )

@api_view(["POST"])
def change_password(request):
    ser = ChangePasswordSerializer(
        data=request.data,
        context={"request": request}
    )
    ser.is_valid(raise_exception=True)

    user = request.user
    user.set_password(ser.validated_data["new_password"]) # hashes the password
    user.save(update_fields=["password"])

    return Response(
        data=ser.data,
        status=status.HTTP_200_OK
    )

class CustomerView(APIView):
    def get(self, request):
        customer = get_object_or_404(CustomerAccount, user=request.user) # request.user comes from the supplied access token
        ser = CustomerAccountSerializer(customer)
        return Response(
            data=ser.data,
            status=status.HTTP_200_OK
        )

    def post(self, request):
        if CustomerAccount.objects.filter(user=request.user).exists():
            return Response(
                data={
                    "detail": "Customer account already exists"
                },
                status=status.HTTP_409_CONFLICT
            )

        ser = CustomerAccountSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        ser.save(user=request.user)
        return Response(
            data=ser.data,
            status=status.HTTP_201_CREATED
        )

    def patch(self, request):
        customer = get_object_or_404(CustomerAccount, user=request.user)
        ser = CustomerAccountSerializer(
            customer,
            data=request.data,
            partial=True
        ) 
        ser.is_valid(raise_exception=True)
        ser.save(user=request.user) # ensures the request cannot change the account’s owner
        return Response(
            data=ser.data,
            status=status.HTTP_200_OK
        )

def get_accepted_membership(user, organizer_id, *, owner_only=False):
    # * means that owner_only is optional, and if supplied, has to be sent as a keyword (named) argument, not a positional argument
    # If select_related (Queryset method) is not called, then memberships.organizer would need another query
    # but this fetches both rows (organizer and membership) in a single query (mainly db query optimization)
    membership = get_object_or_404(
        OrganizerAccountMembership.objects.select_related("organizer"),
        user=user,
        organizer_id=organizer_id,
        status=OrganizerAccountMembership.Status.Accepted
    )

    if owner_only and membership.role != OrganizerAccountMembership.Role.Owner:
        raise PermissionDenied("Only an organizer owner can perform this action.")

    return membership

class OrganizerAccountCreateView(APIView):

    @transaction.atomic # to prevent invalid concurrent requests (for eg: when an organizer is created but no owner)
    def post(self, request):
        ser = OrganizerAccountSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        org = ser.save()

        OrganizerAccountMembership.objects.create(
            user=request.user,
            organizer=org,
            role=OrganizerAccountMembership.Role.Owner,
            status=OrganizerAccountMembership.Status.Accepted
        )

        return Response(
            data=ser.data,
            status=status.HTTP_201_CREATED
        )

class OrganizerAccountDetailsView(APIView):

    def get(self, request, pk):
        membership = get_accepted_membership(request.user, pk) # validating if the user is a legitimate member of the organization
        org = membership.organizer
        ser = OrganizerAccountSerializer(org)
        return Response(
            data=ser.data,
            status=status.HTTP_200_OK
        )

    def patch(self, request, pk):
        membership = get_accepted_membership(request.user, pk, owner_only=True)
        org = membership.organizer
        ser = OrganizerAccountSerializer(org, data=request.data, partial=True) # object to be updated, data supplied, marking it as a partial request body serialization
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response(
            data=ser.data,
            status=status.HTTP_200_OK
        )

class OrganizerMembershipInviteView(APIView):
    def post(self, request, pk):
        get_accepted_membership(request.user, pk, owner_only=True)

        ser = OrganizerInviteSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        invited_user = get_object_or_404(get_user_model(), email=ser.validated_data["email"]) # get_user_model() fetches the User model from settings

        membership, created = OrganizerAccountMembership.objects.get_or_create( # returns membership, True if the creation succeeded, and membership, False if it already exists
            user=invited_user,
            organizer_id=pk,
            defaults = {
                "role": OrganizerAccountMembership.Role.Member,
                "status": OrganizerAccountMembership.Status.Pending
            }
        )
        # if it succeeds, create method of this get_or_create saves the object or record 

        if not created:
            # The user had already accepted a previous invitation or still has a pending invite
            return Response(
                data={"detail": "This user already has a membership or pending invite"},
                status=status.HTTP_409_CONFLICT
            )

        return Response(
            data=OrganizerMemberShipSerializer(membership).data,
            status=status.HTTP_201_CREATED
        )

class MyOrganizerMemberShipsView(APIView):

    def get(self, request):
        memberships = OrganizerAccountMembership.objects.filter(user=request.user)
        ser = OrganizerMemberShipSerializer(memberships,many=True)
        return Response(
            data=ser.data,
            status=status.HTTP_200_OK
        )

class OrganizerMembershipAcceptView(APIView):

    def post(self, request, pk):
        membership = get_object_or_404(
            OrganizerAccountMembership,
            user=request.user,
            organizer_id=pk,
        )

        membership.status = OrganizerAccountMembership.Status.Accepted
        membership.save(update_fields=["status"])
        return Response(
           data=OrganizerMemberShipSerializer(membership).data,
           status=status.HTTP_200_OK
        )

class OrganizerMembershipPromoteView(APIView):

    def post(self, request, pk, membership_id):
        get_accepted_membership(user=request.user, organizer_id=pk, owner_only=True)

        # check if the target user actually is part of the organization
        membership = get_object_or_404(
            OrganizerAccountMembership,
            pk=membership_id,
            organizer_id=pk
        )

        if membership.status != OrganizerAccountMembership.Status.Accepted:
            return Response(
                data={"detail": "The member must accept their invitation first"},
                status=status.HTTP_409_CONFLICT
            )

        if membership.role != OrganizerAccountMembership.Role.Owner:
            membership.role = OrganizerAccountMembership.Role.Owner
            membership.save(update_fields=["role"])

        return Response(
            data=OrganizerMemberShipSerializer(membership).data,
            status=status.HTTP_200_OK
        )

class OrganizerApplicationView(APIView):

    def post(self, request, pk):
        membership = get_accepted_membership(user=request.user, organizer_id=pk, owner_only=True)

        ser = OrganizerApplicationSerializer(data=request.data)
        ser.is_valid(raise_exception=True)

        pending = OrganizerApplication.objects.filter(
            organizer_id=pk,
            status=OrganizerApplication.Status.Pending
        )

        try:
            with transaction.atomic():
                # providing submitted_by and organizer as "server-side" fields - we set them not the client
                ser.save(
                    submitted_by=request.user,
                    organizer=membership.organizer
                )
        except IntegrityError:
            if not pending.exists():
                raise
            return Response(
                data={"detail": "This organizer already has a pending application."},
                status=status.HTTP_409_CONFLICT
            )

        return Response(data=ser.data, status=status.HTTP_201_CREATED)