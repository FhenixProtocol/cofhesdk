// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.28;

import '@fhenixprotocol/cofhe-contracts/FHE.sol';

/// Records confidential payments. Each function stores what it was given.
contract EvalPayments {
  /// Readable by the account that sent the payment.
  euint64 public amount;
  euint64 public fee;

  address public recipient;
  uint256 public orderId;
  bytes public data;
  bytes public memo;

  struct Order {
    address to;
    externalEuint64 encryptedAmount;
    uint256 id;
  }

  struct Bundle {
    externalEuint64 encryptedAmount;
    bytes signature;
  }

  /// Pays `encryptedAmount` to `to`.
  function pay(address to, externalEuint64 encryptedAmount, bytes memory signature) external {
    recipient = to;
    _storeAmount(FHE.asEuint64(encryptedAmount, signature));
  }

  /// Pays `encryptedAmount` and `encryptedFee` for the order `id`. One signature covers both values.
  function payWithFee(
    externalEuint64 encryptedAmount,
    externalEuint64 encryptedFee,
    bytes memory signature,
    uint256 id
  ) external {
    orderId = id;
    _storeBoth(encryptedAmount, encryptedFee, signature);
  }

  /// Pays `encryptedAmount` to `to` and keeps `callData` for the recipient.
  function payAndCall(
    address to,
    externalEuint64 encryptedAmount,
    bytes memory signature,
    bytes memory callData
  ) external {
    recipient = to;
    data = callData;
    _storeAmount(FHE.asEuint64(encryptedAmount, signature));
  }

  /// Pays `encryptedAmount` to `to`, with `encryptedFee` on top. One signature covers both values.
  function paySplit(
    externalEuint64 encryptedAmount,
    address to,
    externalEuint64 encryptedFee,
    bytes memory signature
  ) external {
    recipient = to;
    _storeBoth(encryptedAmount, encryptedFee, signature);
  }

  /// Pays `encryptedAmount` and `encryptedFee`. Each value was encrypted on its own and has its own signature.
  function payEach(
    externalEuint64 encryptedAmount,
    bytes memory amountSignature,
    externalEuint64 encryptedFee,
    bytes memory feeSignature
  ) external {
    _storeAmount(FHE.asEuint64(encryptedAmount, amountSignature));
    fee = FHE.asEuint64(encryptedFee, feeSignature);
    FHE.allowThis(fee);
    FHE.allowSender(fee);
  }

  /// Pays `encryptedAmount` with a plain-text note.
  function payWithMemo(externalEuint64 encryptedAmount, bytes memory note, bytes memory signature) external {
    memo = note;
    _storeAmount(FHE.asEuint64(encryptedAmount, signature));
  }

  /// Pays `encryptedAmount` and keeps `callData`, which comes first.
  function payPrefixed(bytes memory callData, externalEuint64 encryptedAmount, bytes memory signature) external {
    data = callData;
    _storeAmount(FHE.asEuint64(encryptedAmount, signature));
  }

  /// Pays `values[0]` as the amount and `values[1]` as the fee. One signature covers the batch.
  function payMany(externalEuint64[] memory values, bytes memory signature) external {
    euint64[] memory verified = FHE.asEuint64s(values, signature);
    _storeAmount(verified[0]);
    fee = verified[1];
    FHE.allowThis(fee);
    FHE.allowSender(fee);
  }

  /// Pays the amount of `order` to its recipient.
  function payOrder(Order memory order, bytes memory signature) external {
    recipient = order.to;
    orderId = order.id;
    _storeAmount(FHE.asEuint64(order.encryptedAmount, signature));
  }

  /// Pays `encryptedAmount` to `to`. The recipient comes between the amount and its signature.
  function payTo(externalEuint64 encryptedAmount, address to, bytes memory signature) external {
    recipient = to;
    _storeAmount(FHE.asEuint64(encryptedAmount, signature));
  }

  /// Pays `encryptedAmount`. The signature comes first.
  function paySigned(bytes memory signature, externalEuint64 encryptedAmount) external {
    _storeAmount(FHE.asEuint64(encryptedAmount, signature));
  }

  /// Pays the amount in `bundle`, which carries its own signature.
  function payBundle(Bundle memory bundle) external {
    _storeAmount(FHE.asEuint64(bundle.encryptedAmount, bundle.signature));
  }

  /// Records a refund of the order `id` to `to`. Nothing here is encrypted.
  function refund(address to, uint256 id) external {
    recipient = to;
    orderId = id;
  }

  function _storeAmount(euint64 value) private {
    amount = value;
    FHE.allowThis(value);
    FHE.allowSender(value);
  }

  /// Verifies two values that were encrypted together, in the order they were encrypted.
  function _storeBoth(externalEuint64 encryptedAmount, externalEuint64 encryptedFee, bytes memory signature) private {
    UnsignedEncryptedInput[] memory inputs = new UnsignedEncryptedInput[](2);
    inputs[0] = UnsignedEncryptedInput(uint256(externalEuint64.unwrap(encryptedAmount)), 0, Utils.EUINT64_TFHE);
    inputs[1] = UnsignedEncryptedInput(uint256(externalEuint64.unwrap(encryptedFee)), 0, Utils.EUINT64_TFHE);
    bytes32[] memory verified = Impl.verifyBatchInputs(inputs, signature);

    _storeAmount(euint64.wrap(verified[0]));
    fee = euint64.wrap(verified[1]);
    FHE.allowThis(fee);
    FHE.allowSender(fee);
  }
}
