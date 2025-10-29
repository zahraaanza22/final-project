
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

contract Marketplace is Ownable {
    struct Listing {
        address seller;
        address nft;
        uint256 tokenId;
        uint256 priceWei;
        bool active;
    }

    uint256 public feePercent; // e.g., 250 = 2.5%
    uint256 public nextListingId;
    mapping(uint256 => Listing) public listings;

    event Listed(uint256 indexed listingId, address indexed seller, address nft, uint256 tokenId, uint256 priceWei);
    event Sold(uint256 indexed listingId, address indexed buyer);
    event Cancelled(uint256 indexed listingId);

    constructor(uint256 _feeBps) Ownable(msg.sender) {
        require(_feeBps <= 2000, "fee too high");
        feePercent = _feeBps;
    }

    function listItem(address nft, uint256 tokenId, uint256 priceWei) external {
        require(priceWei > 0, "price=0");
        IERC721 erc = IERC721(nft);
        require(erc.ownerOf(tokenId) == msg.sender, "not owner");
        require(erc.getApproved(tokenId) == address(this) || erc.isApprovedForAll(msg.sender, address(this)), "not approved");

        nextListingId += 1;
        listings[nextListingId] = Listing({
            seller: msg.sender,
            nft: nft,
            tokenId: tokenId,
            priceWei: priceWei,
            active: true
        });

        emit Listed(nextListingId, msg.sender, nft, tokenId, priceWei);
    }

    function buy(uint256 listingId) external payable {
        Listing storage L = listings[listingId];
        require(L.active, "inactive");
        require(msg.value >= L.priceWei, "insufficient");

        // Compute fee
        uint256 fee = (L.priceWei * feePercent) / 10000;
        uint256 sellerAmount = L.priceWei - fee;

        // Effects
        L.active = false;

        // Interactions
        // pay seller
        (bool ok1,) = payable(L.seller).call{value: sellerAmount}("");
        require(ok1, "pay seller failed");
        // pay fee to owner
        (bool ok2,) = payable(owner()).call{value: fee}("");
        require(ok2, "pay fee failed");

        // transfer NFT
        IERC721(L.nft).safeTransferFrom(L.seller, msg.sender, L.tokenId);

        emit Sold(listingId, msg.sender);

        // refund change if overpaid
        uint256 over = msg.value - L.priceWei;
        if (over > 0) {
            (bool ok3,) = payable(msg.sender).call{value: over}("");
            require(ok3, "refund failed");
        }
    }

    function cancel(uint256 listingId) external {
        Listing storage L = listings[listingId];
        require(L.active, "inactive");
        require(L.seller == msg.sender || msg.sender == owner(), "no auth");
        L.active = false;
        emit Cancelled(listingId);
    }
}
